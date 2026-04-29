/**
 * src/db/tenantSchema.ts
 *
 * Drizzle ORM table definitions for per-tenant schemas.
 *
 * Each tenant gets an isolated PostgreSQL schema named `tenant_{slug}`.
 * Call getTenantTables(slug) to get fully-typed table objects scoped to
 * that tenant's schema. The same column definitions are reused across all
 * tenants — only the schema name differs.
 *
 * Table provisioning (CREATE SCHEMA + CREATE TABLE) is handled by
 * tenantProvisioningService.ts when a tenant is first created.
 */

import {
  pgSchema,
  text,
  numeric,
  integer,
  bigint,
  boolean,
  date,
  timestamp,
} from "drizzle-orm/pg-core";

export type TaskStatus = "TODO" | "IN_PROGRESS" | "DONE" | "BLOCKED";
export type TaskPriority = "LOW" | "MEDIUM" | "HIGH";

/**
 * Returns Drizzle table objects scoped to the given tenant's schema.
 *
 * @param slug - The tenant's URL-safe slug (e.g. "acme-architects").
 *               Used to construct the PostgreSQL schema name: tenant_{slug}.
 * @returns    Object containing all per-tenant table definitions.
 */
export function getTenantTables(slug: string) {
  const schema = pgSchema(`tenant_${slug}`);

  /**
   * Projects table — architectural projects managed by the tenant firm.
   *
   * budget is stored in Crore (₹ Cr) as a NUMERIC to avoid float rounding.
   * assignedPmId is a reference to public.tenant_users.id — stored as plain
   * text without a DB-level FK constraint (cross-schema FKs are avoided for
   * schema portability; integrity is enforced in the service layer).
   *
   * tasksDone / tasksTotal: manually tracked in phase 1.
   * Phase 2 will compute these from the tasks table via aggregates.
   */
  const projects = schema.table("projects", {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),

    name: text("name").notNull(),
    location: text("location"),

    /** Budget in Indian Rupees Crore (e.g. 1.50 = ₹1.50 Cr). */
    budget: numeric("budget", { precision: 15, scale: 2 }),

    /** Expected project handover date. Stored as ISO DATE string "YYYY-MM-DD". */
    handoverDate: date("handover_date"),

    clientName: text("client_name"),
    description: text("description"),

    /** FK to public.tenant_users.id — no cross-schema FK constraint. */
    assignedPmId: text("assigned_pm_id"),

    /** Tasks completed. Manually tracked until the tasks module is built. */
    tasksDone: integer("tasks_done").notNull().default(0),

    /** Total tasks in this project. Manually tracked until tasks module. */
    tasksTotal: integer("tasks_total").notNull().default(0),

    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .notNull()
      .$onUpdateFn(() => new Date()),
  });

  /**
   * Tasks table — work items belonging to a project.
   *
   * projectId / assignedToId / createdById are plain-text references to
   * public.tenant_users.id and the tenant schema's projects.id.
   * No DB-level FK constraints (cross-schema FKs are avoided); integrity is
   * enforced in the service layer.
   *
   * status:   TODO | IN_PROGRESS | DONE | BLOCKED
   * priority: LOW  | MEDIUM      | HIGH
   */
  const tasks = schema.table("tasks", {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),

    projectId: text("project_id").notNull(),
    title: text("title").notNull(),
    description: text("description"),

    status: text("status").notNull().default("TODO"),
    priority: text("priority").notNull().default("MEDIUM"),

    /** FK to public.tenant_users.id — no cross-schema FK constraint. */
    assignedToId: text("assigned_to_id"),

    dueDate: date("due_date"),

    /** FK to public.tenant_users.id — the user who created the task. */
    createdById: text("created_by_id").notNull(),

    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .notNull()
      .$onUpdateFn(() => new Date()),
  });

  /**
   * Project members — explicit per-user document permissions for a project.
   * Tenant admins and the assigned PM always have full access regardless of this table.
   */
  const projectMembers = schema.table("project_members", {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    projectId: text("project_id").notNull(),
    userId: text("user_id").notNull(),
    canView: boolean("can_view").notNull().default(true),
    canUpload: boolean("can_upload").notNull().default(false),
    canDownload: boolean("can_download").notNull().default(false),
    addedById: text("added_by_id").notNull(),
    addedAt: timestamp("added_at").defaultNow().notNull(),
  });

  /**
   * Project folders — the live folder tree for a project's document store.
   * Mirrors a template's folder tree when a template is applied; can diverge after that.
   * s3Key holds the full S3 prefix with a trailing slash.
   */
  const projectFolders = schema.table("project_folders", {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    projectId: text("project_id").notNull(),
    name: text("name").notNull(),
    parentId: text("parent_id"),
    s3Key: text("s3_key").notNull(),
    createdById: text("created_by_id").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  });

  /**
   * Project files — metadata for every document uploaded to a project.
   * The actual bytes live in S3 at s3Key; this table is the queryable index.
   * status: UPLOADING → AVAILABLE (after presigned PUT completes)
   *         DELETING  → (record removed once S3 delete succeeds)
   */
  const projectFiles = schema.table("project_files", {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    projectId: text("project_id").notNull(),
    folderId: text("folder_id"),
    name: text("name").notNull(),
    s3Key: text("s3_key").notNull(),
    mimeType: text("mime_type"),
    sizeBytes: bigint("size_bytes", { mode: "number" }),
    status: text("status").notNull().default("UPLOADING"),
    uploadedById: text("uploaded_by_id").notNull(),
    uploadedAt: timestamp("uploaded_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull().$onUpdateFn(() => new Date()),
  });

  return { schema, projects, tasks, projectMembers, projectFolders, projectFiles };
}

export type ProjectRow      = ReturnType<typeof getTenantTables>["projects"]["$inferSelect"];
export type TaskRow         = ReturnType<typeof getTenantTables>["tasks"]["$inferSelect"];
export type ProjectMemberRow = ReturnType<typeof getTenantTables>["projectMembers"]["$inferSelect"];
export type ProjectFolderRow = ReturnType<typeof getTenantTables>["projectFolders"]["$inferSelect"];
export type ProjectFileRow   = ReturnType<typeof getTenantTables>["projectFiles"]["$inferSelect"];
