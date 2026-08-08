/**
 * src/services/tenantProvisioningService.ts
 *
 * Provisions (and upgrades) the per-tenant PostgreSQL schema.
 * All statements use IF NOT EXISTS / IF EXISTS so this is fully idempotent —
 * safe to call for both new tenants and existing tenants that need new tables.
 *
 * Schema version history:
 *   v1 — projects, tasks, project_members (boolean flags), project_folders, project_files
 *   v2 — project_file_versions, file_approval_requests, file_approval_steps
 *   v3 — folder_role_permissions, file_role_permissions, permission_audit_log,
 *         client_invitations; project_members migrated to role-based; stopInheritance added
 *   v4 — projects.budget_viewer_ids (explicit per-user budget visibility grants)
 */

import { sql } from "drizzle-orm";
import { db } from "../config/database";
import { tenants } from "../db/schema";

export async function provisionTenantSchema(slug: string): Promise<void> {
  const s = `tenant_${slug}`;

  // ── Schema ──────────────────────────────────────────────────────────────────

  await db.execute(sql`CREATE SCHEMA IF NOT EXISTS ${sql.identifier(s)}`);

  // ── Projects ─────────────────────────────────────────────────────────────────

  await db.execute(sql.raw(`
    CREATE TABLE IF NOT EXISTS "${s}".projects (
      id               TEXT          PRIMARY KEY,
      name             TEXT          NOT NULL,
      location         TEXT,
      budget           NUMERIC(15,2),
      handover_date    DATE,
      client_name      TEXT,
      description      TEXT,
      assigned_pm_id   TEXT,
      assigned_sa_id   TEXT,
      assigned_fm_id   TEXT,
      consultant_id    TEXT,
      consultant_email TEXT,
      client_email     TEXT,
      client_mobile    TEXT,
      budget_viewer_ids JSONB        NOT NULL DEFAULT '[]'::jsonb,
      tasks_done       INTEGER       NOT NULL DEFAULT 0,
      tasks_total      INTEGER       NOT NULL DEFAULT 0,
      created_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
      updated_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW()
    )
  `));

  for (const col of [
    "assigned_sa_id TEXT",
    "assigned_fm_id TEXT",
    "consultant_id TEXT",
    "consultant_email TEXT",
    "client_email TEXT",
    "client_mobile TEXT",
    "budget_viewer_ids JSONB NOT NULL DEFAULT '[]'::jsonb",
  ]) {
    await db.execute(sql.raw(`ALTER TABLE "${s}".projects ADD COLUMN IF NOT EXISTS ${col}`));
  }

  // ── Tasks ─────────────────────────────────────────────────────────────────────

  await db.execute(sql.raw(`
    CREATE TABLE IF NOT EXISTS "${s}".tasks (
      id              TEXT          PRIMARY KEY,
      project_id      TEXT          NOT NULL,
      title           TEXT          NOT NULL,
      description     TEXT,
      status          TEXT          NOT NULL DEFAULT 'TODO',
      priority        TEXT          NOT NULL DEFAULT 'MEDIUM',
      assigned_to_id  TEXT,
      due_date        DATE,
      created_by_id   TEXT          NOT NULL,
      created_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
      updated_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW()
    )
  `));

  // ── Project Members (v3 schema — role-based) ──────────────────────────────────
  // v1/v2 used boolean can_view/can_upload/can_download with UNIQUE(project_id, user_id).
  // v3 uses role_id with UNIQUE(project_id, user_id, role_id) to allow multiple roles.

  await db.execute(sql.raw(`
    CREATE TABLE IF NOT EXISTS "${s}".project_members (
      id          TEXT        PRIMARY KEY,
      project_id  TEXT        NOT NULL REFERENCES "${s}".projects(id) ON DELETE CASCADE,
      user_id     TEXT        NOT NULL,
      role_id     TEXT        NOT NULL,
      added_by_id TEXT        NOT NULL,
      added_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `));

  // Migrate existing project_members: add role_id if missing, drop boolean columns.
  await db.execute(sql.raw(`ALTER TABLE "${s}".project_members ADD COLUMN IF NOT EXISTS role_id TEXT NOT NULL DEFAULT ''`));
  await db.execute(sql.raw(`ALTER TABLE "${s}".project_members DROP COLUMN IF EXISTS can_view`));
  await db.execute(sql.raw(`ALTER TABLE "${s}".project_members DROP COLUMN IF EXISTS can_upload`));
  await db.execute(sql.raw(`ALTER TABLE "${s}".project_members DROP COLUMN IF EXISTS can_download`));

  // Drop old unique constraint on (project_id, user_id), add new one including role_id.
  await db.execute(sql.raw(`
    ALTER TABLE "${s}".project_members
      DROP CONSTRAINT IF EXISTS project_members_project_id_user_id_key
  `));
  await db.execute(sql.raw(`
    CREATE UNIQUE INDEX IF NOT EXISTS project_members_project_user_role_uq
    ON "${s}".project_members (project_id, user_id, role_id)
  `));

  // ── Project Folders ───────────────────────────────────────────────────────────

  await db.execute(sql.raw(`
    CREATE TABLE IF NOT EXISTS "${s}".project_folders (
      id                TEXT        PRIMARY KEY,
      project_id        TEXT        NOT NULL REFERENCES "${s}".projects(id) ON DELETE CASCADE,
      name              TEXT        NOT NULL,
      parent_id         TEXT,
      s3_key            TEXT        NOT NULL,
      tags              JSONB       NOT NULL DEFAULT '[]'::jsonb,
      document_type     TEXT,
      stop_inheritance  BOOLEAN     NOT NULL DEFAULT FALSE,
      created_by_id     TEXT        NOT NULL,
      created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `));

  await db.execute(sql.raw(`ALTER TABLE "${s}".project_folders ADD COLUMN IF NOT EXISTS tags JSONB NOT NULL DEFAULT '[]'::jsonb`));
  await db.execute(sql.raw(`ALTER TABLE "${s}".project_folders ADD COLUMN IF NOT EXISTS document_type TEXT`));
  await db.execute(sql.raw(`ALTER TABLE "${s}".project_folders ADD COLUMN IF NOT EXISTS stop_inheritance BOOLEAN NOT NULL DEFAULT FALSE`));

  // ── Folder Role Permissions ───────────────────────────────────────────────────
  // One row per (folder, role) — absence means NOT_SET (inherit from parent).

  await db.execute(sql.raw(`
    CREATE TABLE IF NOT EXISTS "${s}".folder_role_permissions (
      id          TEXT        PRIMARY KEY,
      folder_id   TEXT        NOT NULL REFERENCES "${s}".project_folders(id) ON DELETE CASCADE,
      role_id     TEXT        NOT NULL,
      permission  TEXT        NOT NULL DEFAULT 'NOT_SET',
      set_by_id   TEXT        NOT NULL,
      set_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (folder_id, role_id)
    )
  `));

  // ── Permission Audit Log ──────────────────────────────────────────────────────

  await db.execute(sql.raw(`
    CREATE TABLE IF NOT EXISTS "${s}".permission_audit_log (
      id                  TEXT        PRIMARY KEY,
      project_id          TEXT        NOT NULL,
      entity_type         TEXT        NOT NULL,
      entity_id           TEXT        NOT NULL,
      entity_name         TEXT        NOT NULL,
      entity_path         TEXT        NOT NULL,
      role_id             TEXT        NOT NULL,
      role_name           TEXT        NOT NULL,
      previous_permission TEXT,
      new_permission      TEXT        NOT NULL,
      change_type         TEXT        NOT NULL,
      changed_by_id       TEXT        NOT NULL,
      changed_by_name     TEXT        NOT NULL,
      changed_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `));

  await db.execute(sql.raw(`
    CREATE INDEX IF NOT EXISTS idx_perm_audit_project
    ON "${s}".permission_audit_log (project_id, changed_at DESC)
  `));
  await db.execute(sql.raw(`
    CREATE INDEX IF NOT EXISTS idx_perm_audit_entity
    ON "${s}".permission_audit_log (entity_type, entity_id, changed_at DESC)
  `));

  // ── Client Invitations ────────────────────────────────────────────────────────

  await db.execute(sql.raw(`
    CREATE TABLE IF NOT EXISTS "${s}".client_invitations (
      id           TEXT        PRIMARY KEY,
      project_id   TEXT        NOT NULL REFERENCES "${s}".projects(id) ON DELETE CASCADE,
      user_id      TEXT        NOT NULL,
      email        TEXT        NOT NULL,
      invited_by_id TEXT       NOT NULL,
      invited_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      accepted_at  TIMESTAMPTZ,
      expires_at   TIMESTAMPTZ NOT NULL,
      UNIQUE (project_id, email)
    )
  `));

  // ── Project File Versions ─────────────────────────────────────────────────────

  await db.execute(sql.raw(`
    CREATE TABLE IF NOT EXISTS "${s}".project_file_versions (
      id               TEXT        PRIMARY KEY,
      file_id          TEXT        NOT NULL,
      version_number   INTEGER     NOT NULL,
      s3_key           TEXT        NOT NULL,
      mime_type        TEXT,
      size_bytes       BIGINT,
      upload_status    TEXT        NOT NULL DEFAULT 'UPLOADING',
      workflow_status  TEXT        NOT NULL DEFAULT 'DRAFT',
      uploaded_by_id   TEXT        NOT NULL,
      uploaded_at      TIMESTAMPTZ,
      is_latest        BOOLEAN     NOT NULL DEFAULT TRUE,
      created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `));

  // ── Project Files ─────────────────────────────────────────────────────────────

  await db.execute(sql.raw(`
    CREATE TABLE IF NOT EXISTS "${s}".project_files (
      id                  TEXT        PRIMARY KEY,
      project_id          TEXT        NOT NULL REFERENCES "${s}".projects(id) ON DELETE CASCADE,
      folder_id           TEXT        REFERENCES "${s}".project_folders(id) ON DELETE SET NULL,
      name                TEXT        NOT NULL,
      document_type       TEXT,
      tags                JSONB       NOT NULL DEFAULT '[]'::jsonb,
      current_version_id  TEXT,
      created_by_id       TEXT        NOT NULL DEFAULT '',
      created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `));

  // ── File Role Permissions ─────────────────────────────────────────────────────
  // Per-file overrides — inherits from parent folder when NOT_SET.
  // Must come after project_files (FK reference) is created above.

  await db.execute(sql.raw(`
    CREATE TABLE IF NOT EXISTS "${s}".file_role_permissions (
      id          TEXT        PRIMARY KEY,
      file_id     TEXT        NOT NULL REFERENCES "${s}".project_files(id) ON DELETE CASCADE,
      role_id     TEXT        NOT NULL,
      permission  TEXT        NOT NULL DEFAULT 'NOT_SET',
      set_by_id   TEXT        NOT NULL,
      set_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (file_id, role_id)
    )
  `));

  // ── Migrate existing project_files (legacy → versioned) ───────────────────────

  const legacyCheck = await db.execute(sql.raw(`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = '${s}'
      AND table_name   = 'project_files'
      AND column_name  = 's3_key'
  `));

  if ((legacyCheck as any).rows?.length > 0) {
    await db.execute(sql.raw(`ALTER TABLE "${s}".project_files ADD COLUMN IF NOT EXISTS document_type TEXT`));
    await db.execute(sql.raw(`ALTER TABLE "${s}".project_files ADD COLUMN IF NOT EXISTS tags JSONB NOT NULL DEFAULT '[]'::jsonb`));
    await db.execute(sql.raw(`ALTER TABLE "${s}".project_files ADD COLUMN IF NOT EXISTS current_version_id TEXT`));
    await db.execute(sql.raw(`ALTER TABLE "${s}".project_files ADD COLUMN IF NOT EXISTS created_by_id TEXT NOT NULL DEFAULT ''`));

    await db.execute(sql.raw(`
      INSERT INTO "${s}".project_file_versions
        (id, file_id, version_number, s3_key, mime_type, size_bytes,
         upload_status, workflow_status, uploaded_by_id, uploaded_at, is_latest, created_at)
      SELECT
        gen_random_uuid()::text, pf.id, 1, pf.s3_key, pf.mime_type, pf.size_bytes,
        CASE WHEN pf.status = 'AVAILABLE' THEN 'AVAILABLE' ELSE 'UPLOADING' END,
        'DRAFT', pf.uploaded_by_id, pf.uploaded_at, TRUE, pf.created_at
      FROM "${s}".project_files pf
      WHERE pf.id NOT IN (SELECT DISTINCT file_id FROM "${s}".project_file_versions)
    `));

    await db.execute(sql.raw(`
      UPDATE "${s}".project_files pf
      SET current_version_id = (
        SELECT pfv.id FROM "${s}".project_file_versions pfv
        WHERE pfv.file_id = pf.id ORDER BY pfv.version_number DESC LIMIT 1
      ),
      created_by_id = COALESCE(pf.uploaded_by_id, '')
      WHERE pf.current_version_id IS NULL
    `));

    for (const col of ["s3_key", "mime_type", "size_bytes", "status", "uploaded_by_id", "uploaded_at"]) {
      await db.execute(sql.raw(`ALTER TABLE "${s}".project_files DROP COLUMN IF EXISTS ${col}`));
    }
  } else {
    await db.execute(sql.raw(`ALTER TABLE "${s}".project_files ADD COLUMN IF NOT EXISTS document_type TEXT`));
    await db.execute(sql.raw(`ALTER TABLE "${s}".project_files ADD COLUMN IF NOT EXISTS tags JSONB NOT NULL DEFAULT '[]'::jsonb`));
    await db.execute(sql.raw(`ALTER TABLE "${s}".project_files ADD COLUMN IF NOT EXISTS current_version_id TEXT`));
    await db.execute(sql.raw(`ALTER TABLE "${s}".project_files ADD COLUMN IF NOT EXISTS created_by_id TEXT NOT NULL DEFAULT ''`));
  }

  // ── File Approval Requests ────────────────────────────────────────────────────

  await db.execute(sql.raw(`
    CREATE TABLE IF NOT EXISTS "${s}".file_approval_requests (
      id               TEXT        PRIMARY KEY,
      file_id          TEXT        NOT NULL REFERENCES "${s}".project_files(id) ON DELETE CASCADE,
      version_id       TEXT        NOT NULL,
      workflow_type    TEXT        NOT NULL,
      status           TEXT        NOT NULL DEFAULT 'ACTIVE',
      requested_by_id  TEXT        NOT NULL,
      cancelled_by_id  TEXT,
      cancelled_at     TIMESTAMPTZ,
      created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `));

  // ── File Approval Steps ───────────────────────────────────────────────────────

  await db.execute(sql.raw(`
    CREATE TABLE IF NOT EXISTS "${s}".file_approval_steps (
      id                      TEXT        PRIMARY KEY,
      request_id              TEXT        NOT NULL REFERENCES "${s}".file_approval_requests(id) ON DELETE CASCADE,
      file_id                 TEXT        NOT NULL,
      version_id              TEXT        NOT NULL,
      stage                   TEXT        NOT NULL,
      step_order              INTEGER     NOT NULL,
      status                  TEXT        NOT NULL DEFAULT 'PENDING',
      approver_id             TEXT,
      approver_email          TEXT,
      approver_name           TEXT,
      comment                 TEXT,
      magic_token             TEXT,
      magic_token_expires_at  TIMESTAMPTZ,
      requested_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      responded_at            TIMESTAMPTZ,
      created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `));

  await db.execute(sql.raw(`
    CREATE INDEX IF NOT EXISTS idx_approval_steps_magic_token
    ON "${s}".file_approval_steps (magic_token)
    WHERE magic_token IS NOT NULL
  `));

  // ── template_folder_role_permissions migration (public schema) ────────────────
  await db.execute(sql.raw(`
    CREATE TABLE IF NOT EXISTS public.template_folder_role_permissions (
      id                      TEXT        PRIMARY KEY,
      template_folder_id      TEXT        NOT NULL REFERENCES public.template_folders(id) ON DELETE CASCADE,
      role_id                 TEXT        NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
      permission              TEXT        NOT NULL DEFAULT 'NOT_SET',
      apply_to_subdirectories BOOLEAN     NOT NULL DEFAULT FALSE,
      excluded_folder_ids     JSONB       NOT NULL DEFAULT '[]'::jsonb,
      created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (template_folder_id, role_id)
    )
  `));
}

export async function provisionAllTenantSchemas(): Promise<void> {
  const allTenants = await db.select({ slug: tenants.slug }).from(tenants);
  for (const tenant of allTenants) {
    await provisionTenantSchema(tenant.slug);
    console.log(`✅ Schema provisioned: tenant_${tenant.slug}`);
  }
}
