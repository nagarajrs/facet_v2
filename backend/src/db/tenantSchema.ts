/**
 * src/db/tenantSchema.ts
 *
 * Drizzle ORM table definitions for per-tenant schemas.
 * Call getTenantTables(slug) to get fully-typed table objects for a tenant.
 *
 * Permission model (4 levels):
 *   NOT_SET  — inherit from parent folder; NONE at root or when inheritance stopped.
 *   NONE     — intentional denial.
 *   VIEWER   — view folder tree + preview files in browser.
 *   FULL     — view + preview + upload + download + delete + manage members.
 *
 * Most-permissive resolution: when a user has multiple project roles,
 * the highest effective permission across all roles wins.
 * Hierarchy: FULL > VIEWER > NONE.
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
  jsonb,
} from "drizzle-orm/pg-core";

export type TaskStatus = "TODO" | "IN_PROGRESS" | "DONE" | "BLOCKED";
export type TaskPriority = "LOW" | "MEDIUM" | "HIGH";
export type DocumentType = "DESIGN" | "FINANCE";
export type WorkflowStatus =
  | "DRAFT"
  | "PENDING_PM"
  | "PENDING_SA"
  | "PENDING_FM"
  | "AWAITING_PM_ACTION"
  | "PENDING_CONSULTANT"
  | "CONSULTANT_APPROVED"
  | "PENDING_CLIENT"
  | "APPROVED"
  | "REJECTED";
export type UploadStatus = "UPLOADING" | "AVAILABLE";
export type ApprovalStage = "PM" | "SA" | "FM" | "CONSULTANT" | "CLIENT";
export type StepStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
export type RequestStatus = "ACTIVE" | "CANCELLED" | "COMPLETED" | "REJECTED";

/**
 * Permission levels for role-based document access.
 * NOT_SET resolves via folder inheritance; all others are concrete.
 */
export type PermissionLevel = "NOT_SET" | "NONE" | "VIEWER" | "FULL";

/**
 * Types of changes recorded in the permission audit log.
 */
export type AuditChangeType =
  | "SET"                  // permission explicitly set for a role
  | "INHERITANCE_STOPPED"  // folder stop-inheritance toggled on
  | "INHERITANCE_RESUMED"  // folder stop-inheritance toggled off
  | "BULK_PUSH_DOWN";      // permission pushed down from parent to children

export function getTenantTables(slug: string) {
  const schema = pgSchema(`tenant_${slug}`);

  // ── Projects ──────────────────────────────────────────────────────────────

  const projects = schema.table("projects", {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    name: text("name").notNull(),
    location: text("location"),
    budget: numeric("budget", { precision: 15, scale: 2 }),
    handoverDate: date("handover_date"),
    clientName: text("client_name"),
    description: text("description"),
    /** tenant_users.id of the project PM — has full document access bypass. */
    assignedPmId: text("assigned_pm_id"),
    assignedSaId: text("assigned_sa_id"),
    assignedFmId: text("assigned_fm_id"),
    consultantId: text("consultant_id"),
    consultantEmail: text("consultant_email"),
    clientEmail: text("client_email"),
    clientMobile: text("client_mobile"),
    /**
     * tenant_users.id values explicitly granted budget visibility by the
     * project's PM or a tenant admin. The PM and admin can always see the
     * budget regardless of this list; everyone else is denied.
     */
    budgetViewerIds: jsonb("budget_viewer_ids").$type<string[]>().notNull().default([]),
    tasksDone: integer("tasks_done").notNull().default(0),
    tasksTotal: integer("tasks_total").notNull().default(0),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull().$onUpdateFn(() => new Date()),
  });

  // ── Tasks ─────────────────────────────────────────────────────────────────

  const tasks = schema.table("tasks", {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    projectId: text("project_id").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    status: text("status").notNull().default("TODO"),
    priority: text("priority").notNull().default("MEDIUM"),
    assignedToId: text("assigned_to_id"),
    dueDate: date("due_date"),
    createdById: text("created_by_id").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull().$onUpdateFn(() => new Date()),
  });

  // ── Project Members ───────────────────────────────────────────────────────
  // A user may appear multiple times in this table with different roleIds,
  // enabling multi-role membership. Most-permissive permission wins across roles.

  const projectMembers = schema.table("project_members", {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    projectId: text("project_id").notNull(),
    userId: text("user_id").notNull(),
    /**
     * Role assigned for this project (from the platform roles table).
     * Determines which folder_role_permissions rows apply to this user.
     * Distinct from the user's global employee role (tenant_users.roleId).
     */
    roleId: text("role_id").notNull(),
    addedById: text("added_by_id").notNull(),
    addedAt: timestamp("added_at").defaultNow().notNull(),
  });

  // ── Project Folders ───────────────────────────────────────────────────────

  const projectFolders = schema.table("project_folders", {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    projectId: text("project_id").notNull(),
    name: text("name").notNull(),
    parentId: text("parent_id"),
    s3Key: text("s3_key").notNull(),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    documentType: text("document_type"),
    /**
     * When true, roles with NOT_SET permission at this folder do NOT walk up
     * the parent chain — they get NONE instead. Allows folder admins to create
     * explicit permission boundaries inside a project hierarchy.
     */
    stopInheritance: boolean("stop_inheritance").notNull().default(false),
    createdById: text("created_by_id").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  });

  // ── Folder Role Permissions ───────────────────────────────────────────────
  // One row per (folder, role) pair. Absence of a row = NOT_SET.
  // Permission is resolved by walking up parentId chain when NOT_SET and
  // the folder's stopInheritance = false.

  const folderRolePermissions = schema.table("folder_role_permissions", {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    /** The project folder this permission applies to. */
    folderId: text("folder_id").notNull(),
    /** roles.id from the public schema (cross-schema text ref, no FK). */
    roleId: text("role_id").notNull(),
    /** The permission granted to this role at this folder. */
    permission: text("permission").notNull().default("NOT_SET"),
    /** tenant_users.id who last set this permission. */
    setById: text("set_by_id").notNull(),
    setAt: timestamp("set_at").defaultNow().notNull(),
  });

  // ── File Role Permissions ─────────────────────────────────────────────────
  // Per-file overrides. If NOT_SET, the file inherits from its parent folder.

  const fileRolePermissions = schema.table("file_role_permissions", {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    fileId: text("file_id").notNull(),
    roleId: text("role_id").notNull(),
    permission: text("permission").notNull().default("NOT_SET"),
    setById: text("set_by_id").notNull(),
    setAt: timestamp("set_at").defaultNow().notNull(),
  });

  // ── Permission Audit Log ──────────────────────────────────────────────────
  // Append-only record of every permission change across folders and files.
  // Entity name and path are denormalised for readable exports.

  const permissionAuditLog = schema.table("permission_audit_log", {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    projectId: text("project_id").notNull(),
    /** FOLDER | FILE */
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    /** Folder or file name at time of change (denormalised). */
    entityName: text("entity_name").notNull(),
    /** Full path e.g. "Drawings / Structural / Rev 1" (denormalised). */
    entityPath: text("entity_path").notNull(),
    /** roles.id of the role whose permission was changed. */
    roleId: text("role_id").notNull(),
    /** Role name at time of change (denormalised). */
    roleName: text("role_name").notNull(),
    previousPermission: text("previous_permission"),
    newPermission: text("new_permission").notNull(),
    /** SET | INHERITANCE_STOPPED | INHERITANCE_RESUMED | BULK_PUSH_DOWN */
    changeType: text("change_type").notNull(),
    changedById: text("changed_by_id").notNull(),
    changedByName: text("changed_by_name").notNull(),
    changedAt: timestamp("changed_at").defaultNow().notNull(),
  });

  // ── Client Invitations ────────────────────────────────────────────────────
  // Tracks email invitations sent to external clients for project access.
  // A tenant_users record is created at invite time (isActive=false) and
  // activated when the client logs in and sets a permanent password.

  const clientInvitations = schema.table("client_invitations", {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    projectId: text("project_id").notNull(),
    /** tenant_users.id — created (isActive=false) at invite time. */
    userId: text("user_id").notNull(),
    email: text("email").notNull(),
    invitedById: text("invited_by_id").notNull(),
    invitedAt: timestamp("invited_at").defaultNow().notNull(),
    /** Set when the client completes their first login and changes password. */
    acceptedAt: timestamp("accepted_at"),
    /** After this time the invitation and account are invalidated. */
    expiresAt: timestamp("expires_at").notNull(),
  });

  // ── Project Files ─────────────────────────────────────────────────────────

  const projectFiles = schema.table("project_files", {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    projectId: text("project_id").notNull(),
    folderId: text("folder_id"),
    name: text("name").notNull(),
    documentType: text("document_type"),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    currentVersionId: text("current_version_id"),
    createdById: text("created_by_id").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull().$onUpdateFn(() => new Date()),
  });

  // ── Project File Versions ─────────────────────────────────────────────────

  const projectFileVersions = schema.table("project_file_versions", {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    fileId: text("file_id").notNull(),
    versionNumber: integer("version_number").notNull(),
    s3Key: text("s3_key").notNull(),
    mimeType: text("mime_type"),
    sizeBytes: bigint("size_bytes", { mode: "number" }),
    uploadStatus: text("upload_status").notNull().default("UPLOADING"),
    workflowStatus: text("workflow_status").notNull().default("DRAFT"),
    uploadedById: text("uploaded_by_id").notNull(),
    uploadedAt: timestamp("uploaded_at"),
    isLatest: boolean("is_latest").notNull().default(true),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  });

  // ── File Approval Requests ────────────────────────────────────────────────

  const fileApprovalRequests = schema.table("file_approval_requests", {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    fileId: text("file_id").notNull(),
    versionId: text("version_id").notNull(),
    workflowType: text("workflow_type").notNull(),
    status: text("status").notNull().default("ACTIVE"),
    requestedById: text("requested_by_id").notNull(),
    cancelledById: text("cancelled_by_id"),
    cancelledAt: timestamp("cancelled_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull().$onUpdateFn(() => new Date()),
  });

  // ── File Approval Steps ───────────────────────────────────────────────────

  const fileApprovalSteps = schema.table("file_approval_steps", {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    requestId: text("request_id").notNull(),
    fileId: text("file_id").notNull(),
    versionId: text("version_id").notNull(),
    stage: text("stage").notNull(),
    stepOrder: integer("step_order").notNull(),
    status: text("status").notNull().default("PENDING"),
    approverId: text("approver_id"),
    approverEmail: text("approver_email"),
    approverName: text("approver_name"),
    comment: text("comment"),
    magicToken: text("magic_token"),
    magicTokenExpiresAt: timestamp("magic_token_expires_at"),
    requestedAt: timestamp("requested_at").defaultNow().notNull(),
    respondedAt: timestamp("responded_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  });

  return {
    schema,
    projects,
    tasks,
    projectMembers,
    projectFolders,
    folderRolePermissions,
    fileRolePermissions,
    permissionAuditLog,
    clientInvitations,
    projectFiles,
    projectFileVersions,
    fileApprovalRequests,
    fileApprovalSteps,
  };
}

export type ProjectRow             = ReturnType<typeof getTenantTables>["projects"]["$inferSelect"];
export type TaskRow                = ReturnType<typeof getTenantTables>["tasks"]["$inferSelect"];
export type ProjectMemberRow       = ReturnType<typeof getTenantTables>["projectMembers"]["$inferSelect"];
export type ProjectFolderRow       = ReturnType<typeof getTenantTables>["projectFolders"]["$inferSelect"];
export type FolderRolePermissionRow = ReturnType<typeof getTenantTables>["folderRolePermissions"]["$inferSelect"];
export type FileRolePermissionRow  = ReturnType<typeof getTenantTables>["fileRolePermissions"]["$inferSelect"];
export type PermissionAuditLogRow  = ReturnType<typeof getTenantTables>["permissionAuditLog"]["$inferSelect"];
export type ClientInvitationRow    = ReturnType<typeof getTenantTables>["clientInvitations"]["$inferSelect"];
export type ProjectFileRow         = ReturnType<typeof getTenantTables>["projectFiles"]["$inferSelect"];
export type ProjectFileVersionRow  = ReturnType<typeof getTenantTables>["projectFileVersions"]["$inferSelect"];
export type FileApprovalRequestRow = ReturnType<typeof getTenantTables>["fileApprovalRequests"]["$inferSelect"];
export type FileApprovalStepRow    = ReturnType<typeof getTenantTables>["fileApprovalSteps"]["$inferSelect"];
