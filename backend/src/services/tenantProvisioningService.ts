/**
 * src/services/tenantProvisioningService.ts
 *
 * Provisions the per-tenant PostgreSQL schema and its initial tables when a
 * new tenant is onboarded.
 *
 * Strategy:
 *   1. CREATE SCHEMA IF NOT EXISTS tenant_{slug}
 *   2. CREATE TABLE IF NOT EXISTS tenant_{slug}.projects (...)
 *   3. CREATE TABLE IF NOT EXISTS tenant_{slug}.tasks (...)
 *
 * Tables are created with IF NOT EXISTS so this function is idempotent —
 * safe to call again if a previous attempt partially failed, or to add new
 * tables to all existing tenants (run via provisionAllTenantSchemas).
 *
 * The slug is validated upstream by slugify() and contains only lowercase
 * letters, digits, and hyphens. Schema names with hyphens require double-
 * quoting in PostgreSQL, which the SQL below handles explicitly.
 */

import { sql } from "drizzle-orm";
import { db } from "../config/database";
import { tenants } from "../db/schema";

/**
 * Creates the PostgreSQL schema and all tenant-specific tables for a tenant.
 * Idempotent — safe to re-run for existing tenants to add new tables.
 *
 * @param slug - The tenant's URL-safe slug (e.g. "acme-architects").
 * @throws     Re-throws any database error — callers should handle rollback.
 */
export async function provisionTenantSchema(slug: string): Promise<void> {
  const schemaName = `tenant_${slug}`;

  await db.execute(
    sql`CREATE SCHEMA IF NOT EXISTS ${sql.identifier(schemaName)}`
  );

  // Projects table — using sql.raw() because pg does not support parameterised DDL.
  // schemaName is safe: constructed from a slugified string [a-z0-9-], double-quoted.
  await db.execute(
    sql.raw(`
      CREATE TABLE IF NOT EXISTS "${schemaName}".projects (
        id             TEXT          PRIMARY KEY,
        name           TEXT          NOT NULL,
        location       TEXT,
        budget         NUMERIC(15,2),
        handover_date  DATE,
        client_name    TEXT,
        description    TEXT,
        assigned_pm_id TEXT,
        tasks_done     INTEGER       NOT NULL DEFAULT 0,
        tasks_total    INTEGER       NOT NULL DEFAULT 0,
        created_at     TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
        updated_at     TIMESTAMPTZ   NOT NULL DEFAULT NOW()
      )
    `)
  );

  // Tasks table
  await db.execute(
    sql.raw(`
      CREATE TABLE IF NOT EXISTS "${schemaName}".tasks (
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
    `)
  );

  // Project members — per-user document permissions
  await db.execute(
    sql.raw(`
      CREATE TABLE IF NOT EXISTS "${schemaName}".project_members (
        id            TEXT        PRIMARY KEY,
        project_id    TEXT        NOT NULL REFERENCES "${schemaName}".projects(id) ON DELETE CASCADE,
        user_id       TEXT        NOT NULL,
        can_view      BOOLEAN     NOT NULL DEFAULT TRUE,
        can_upload    BOOLEAN     NOT NULL DEFAULT FALSE,
        can_download  BOOLEAN     NOT NULL DEFAULT FALSE,
        added_by_id   TEXT        NOT NULL,
        added_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (project_id, user_id)
      )
    `)
  );

  // Project folders — live folder tree for document storage
  await db.execute(
    sql.raw(`
      CREATE TABLE IF NOT EXISTS "${schemaName}".project_folders (
        id            TEXT        PRIMARY KEY,
        project_id    TEXT        NOT NULL REFERENCES "${schemaName}".projects(id) ON DELETE CASCADE,
        name          TEXT        NOT NULL,
        parent_id     TEXT,
        s3_key        TEXT        NOT NULL,
        created_by_id TEXT        NOT NULL,
        created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `)
  );

  // Project files — document metadata (bytes live in S3)
  await db.execute(
    sql.raw(`
      CREATE TABLE IF NOT EXISTS "${schemaName}".project_files (
        id             TEXT        PRIMARY KEY,
        project_id     TEXT        NOT NULL REFERENCES "${schemaName}".projects(id) ON DELETE CASCADE,
        folder_id      TEXT        REFERENCES "${schemaName}".project_folders(id) ON DELETE SET NULL,
        name           TEXT        NOT NULL,
        s3_key         TEXT        NOT NULL UNIQUE,
        mime_type      TEXT,
        size_bytes     BIGINT,
        status         TEXT        NOT NULL DEFAULT 'UPLOADING',
        uploaded_by_id TEXT        NOT NULL,
        uploaded_at    TIMESTAMPTZ,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `)
  );
}

/**
 * Re-provisions all existing tenant schemas.
 * Called from the seed script on startup so any new tables (e.g. tasks) are
 * added to existing tenants idempotently without a separate migration step.
 */
export async function provisionAllTenantSchemas(): Promise<void> {
  const allTenants = await db.select({ slug: tenants.slug }).from(tenants);
  for (const tenant of allTenants) {
    await provisionTenantSchema(tenant.slug);
    console.log(`✅ Schema provisioned: tenant_${tenant.slug}`);
  }
}
