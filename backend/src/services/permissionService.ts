/**
 * src/services/permissionService.ts
 *
 * Core document-permission engine for Archline.
 *
 * Permission levels (4 states):
 *   NOT_SET  — inherit from parent folder (resolved recursively).
 *   NONE     — intentional denial; blocks access regardless of inheritance.
 *   VIEWER   — view folder tree + preview files in browser.
 *   FULL     — view + preview + upload + download + delete + manage members.
 *
 * Resolution rules:
 *   1. If the folder/file has an explicit NONE | VIEWER | FULL row → use it.
 *   2. If NOT_SET and folder.stopInheritance = true → NONE.
 *   3. If NOT_SET → walk up parentId chain; NONE at root if nothing found.
 *   4. When a user has multiple project roles → most-permissive wins:
 *      FULL (3) > VIEWER (2) > NONE (1).
 *   5. PM assigned to the project always bypasses permission checks → FULL.
 */

import { eq, and, inArray, or, isNull } from "drizzle-orm";
import { db } from "../config/database";
import { roles, tenantUsers } from "../db/schema";
import { getTenantTables, PermissionLevel, AuditChangeType } from "../db/tenantSchema";
import { AppError } from "../middleware/errorHandler";

// ── Internal weight map for most-permissive resolution ───────────────────────

const WEIGHT: Record<string, number> = {
  NONE: 1,
  VIEWER: 2,
  FULL: 3,
};

/** Returns the more permissive of two resolved (non-NOT_SET) permissions. */
function maxPermission(
  a: "NONE" | "VIEWER" | "FULL",
  b: "NONE" | "VIEWER" | "FULL"
): "NONE" | "VIEWER" | "FULL" {
  return (WEIGHT[a] ?? 1) >= (WEIGHT[b] ?? 1) ? a : b;
}

// ── Core resolution ───────────────────────────────────────────────────────────

/**
 * Resolves the effective permission for a single role on a folder.
 * Walks up the parent chain when NOT_SET (unless stopInheritance blocks it).
 * Always returns a concrete value: NONE | VIEWER | FULL.
 */
export async function resolveFolderPermission(
  slug: string,
  folderId: string,
  roleId: string
): Promise<"NONE" | "VIEWER" | "FULL"> {
  const { projectFolders, folderRolePermissions } = getTenantTables(slug);

  const [folder] = await db
    .select({ parentId: projectFolders.parentId, stopInheritance: projectFolders.stopInheritance })
    .from(projectFolders)
    .where(eq(projectFolders.id, folderId))
    .limit(1);

  if (!folder) return "NONE";

  const [row] = await db
    .select({ permission: folderRolePermissions.permission })
    .from(folderRolePermissions)
    .where(and(eq(folderRolePermissions.folderId, folderId), eq(folderRolePermissions.roleId, roleId)))
    .limit(1);

  const permission = row?.permission ?? "NOT_SET";

  if (permission !== "NOT_SET") return permission as "NONE" | "VIEWER" | "FULL";

  // NOT_SET — check inheritance rules
  if (folder.stopInheritance) return "NONE";
  if (folder.parentId) return resolveFolderPermission(slug, folder.parentId, roleId);

  return "NONE"; // root folder, no permission set
}

/**
 * Resolves the effective permission for a single role on a file.
 * Falls back to the file's parent folder when NOT_SET.
 */
export async function resolveFilePermission(
  slug: string,
  fileId: string,
  roleId: string
): Promise<"NONE" | "VIEWER" | "FULL"> {
  const { projectFiles, fileRolePermissions } = getTenantTables(slug);

  const [file] = await db
    .select({ folderId: projectFiles.folderId })
    .from(projectFiles)
    .where(eq(projectFiles.id, fileId))
    .limit(1);

  if (!file) return "NONE";

  const [row] = await db
    .select({ permission: fileRolePermissions.permission })
    .from(fileRolePermissions)
    .where(and(eq(fileRolePermissions.fileId, fileId), eq(fileRolePermissions.roleId, roleId)))
    .limit(1);

  const permission = row?.permission ?? "NOT_SET";
  if (permission !== "NOT_SET") return permission as "NONE" | "VIEWER" | "FULL";

  // Inherit from parent folder
  if (file.folderId) return resolveFolderPermission(slug, file.folderId, roleId);

  return "NONE";
}

// ── User-level effective permission ───────────────────────────────────────────

/**
 * Returns all project roles for a user on a given project.
 */
async function getUserProjectRoles(
  slug: string,
  projectId: string,
  userId: string
): Promise<string[]> {
  const { projectMembers } = getTenantTables(slug);

  const rows = await db
    .select({ roleId: projectMembers.roleId })
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)));

  return rows.map((r) => r.roleId);
}

/**
 * Returns the baseline document-access level granted purely by a user's
 * project-level approval role (assignedPmId/assignedSaId/assignedFmId/
 * consultantId), independent of any project_members row or explicit folder
 * permission grant. The PM is a full bypass; the SA/FM/internal Consultant
 * get VIEWER so they can open the document pending their own approval step
 * even before an admin has separately added them as a project member or
 * granted folder permissions — without this, the approval workflow would
 * assign them as the required approver yet block them from viewing the file.
 */
async function getApprovalRoleLevel(
  slug: string,
  projectId: string,
  userId: string
): Promise<"NONE" | "VIEWER" | "FULL"> {
  const { projects } = getTenantTables(slug);

  const [proj] = await db
    .select({
      assignedPmId: projects.assignedPmId,
      assignedSaId: projects.assignedSaId,
      assignedFmId: projects.assignedFmId,
      consultantId: projects.consultantId,
    })
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1);

  if (!proj) return "NONE";
  if (proj.assignedPmId === userId) return "FULL";
  if (proj.assignedSaId === userId || proj.assignedFmId === userId || proj.consultantId === userId) {
    return "VIEWER";
  }
  return "NONE";
}

/**
 * Returns the effective folder permission for a user, considering all their
 * project roles and the PM bypass. Always returns NONE | VIEWER | FULL.
 */
export async function getUserFolderPermission(
  slug: string,
  projectId: string,
  folderId: string,
  userId: string
): Promise<"NONE" | "VIEWER" | "FULL"> {
  const approvalLevel = await getApprovalRoleLevel(slug, projectId, userId);
  if (approvalLevel === "FULL") return "FULL";

  const roleIds = await getUserProjectRoles(slug, projectId, userId);
  let best: "NONE" | "VIEWER" | "FULL" = approvalLevel;
  for (const roleId of roleIds) {
    const perm = await resolveFolderPermission(slug, folderId, roleId);
    best = maxPermission(best, perm);
    if (best === "FULL") break; // can't get higher
  }
  return best;
}

/**
 * Returns the effective file permission for a user across all their project roles.
 */
export async function getUserFilePermission(
  slug: string,
  projectId: string,
  fileId: string,
  userId: string
): Promise<"NONE" | "VIEWER" | "FULL"> {
  const approvalLevel = await getApprovalRoleLevel(slug, projectId, userId);
  if (approvalLevel === "FULL") return "FULL";

  const roleIds = await getUserProjectRoles(slug, projectId, userId);
  let best: "NONE" | "VIEWER" | "FULL" = approvalLevel;
  for (const roleId of roleIds) {
    const perm = await resolveFilePermission(slug, fileId, roleId);
    best = maxPermission(best, perm);
    if (best === "FULL") break;
  }
  return best;
}

/**
 * Bulk-resolves the effective permission for a user across every folder in a
 * project, in 3 queries total (folders, project roles, permission rows) instead
 * of the per-folder/per-level recursion `getUserFolderPermission` would require
 * if called once per folder. Inheritance is resolved in memory against the
 * already-loaded folder set.
 *
 * Used by getFolderTree to filter out folders the user has no access to, and
 * by the frontend (via each folder's `myPermission`) to decide whether to show
 * upload/manage actions for that folder.
 */
export async function getUserFolderPermissionsForProject(
  slug: string,
  projectId: string,
  userId: string
): Promise<Map<string, "NONE" | "VIEWER" | "FULL">> {
  const { projectFolders, folderRolePermissions } = getTenantTables(slug);
  const result = new Map<string, "NONE" | "VIEWER" | "FULL">();

  const allFolders = await db
    .select({
      id: projectFolders.id,
      parentId: projectFolders.parentId,
      stopInheritance: projectFolders.stopInheritance,
    })
    .from(projectFolders)
    .where(eq(projectFolders.projectId, projectId));

  if (allFolders.length === 0) return result;

  const approvalLevel = await getApprovalRoleLevel(slug, projectId, userId);
  if (approvalLevel === "FULL") {
    for (const f of allFolders) result.set(f.id, "FULL");
    return result;
  }

  const roleIds = await getUserProjectRoles(slug, projectId, userId);
  if (roleIds.length === 0) {
    for (const f of allFolders) result.set(f.id, approvalLevel);
    return result;
  }

  const folderIds = allFolders.map((f) => f.id);
  const permRows = await db
    .select({
      folderId: folderRolePermissions.folderId,
      roleId: folderRolePermissions.roleId,
      permission: folderRolePermissions.permission,
    })
    .from(folderRolePermissions)
    .where(and(inArray(folderRolePermissions.folderId, folderIds), inArray(folderRolePermissions.roleId, roleIds)));

  const permByFolder = new Map<string, Map<string, string>>();
  for (const row of permRows) {
    if (!permByFolder.has(row.folderId)) permByFolder.set(row.folderId, new Map());
    permByFolder.get(row.folderId)!.set(row.roleId, row.permission);
  }
  const folderById = new Map(allFolders.map((f) => [f.id, f]));

  function resolveInMemory(folderId: string, roleId: string): "NONE" | "VIEWER" | "FULL" {
    const folder = folderById.get(folderId);
    if (!folder) return "NONE";
    const explicit = permByFolder.get(folderId)?.get(roleId);
    if (explicit && explicit !== "NOT_SET") return explicit as "NONE" | "VIEWER" | "FULL";
    if (folder.stopInheritance) return "NONE";
    if (folder.parentId) return resolveInMemory(folder.parentId, roleId);
    return "NONE";
  }

  for (const f of allFolders) {
    let best: "NONE" | "VIEWER" | "FULL" = approvalLevel;
    for (const roleId of roleIds) {
      best = maxPermission(best, resolveInMemory(f.id, roleId));
      if (best === "FULL") break;
    }
    result.set(f.id, best);
  }
  return result;
}

// ── Permission assertions ─────────────────────────────────────────────────────

/**
 * Throws 403 if the user does not have at least `minLevel` on the folder.
 * PM bypass is applied automatically.
 */
export async function assertFolderAccess(
  slug: string,
  projectId: string,
  folderId: string,
  userId: string,
  minLevel: "VIEWER" | "FULL"
): Promise<void> {
  const effective = await getUserFolderPermission(slug, projectId, folderId, userId);
  if (WEIGHT[effective] < WEIGHT[minLevel]) {
    throw new AppError(403, "FORBIDDEN", "You do not have permission to perform this action on this folder.");
  }
}

/**
 * Throws 403 if the user does not have at least `minLevel` on the file.
 */
export async function assertFileAccess(
  slug: string,
  projectId: string,
  fileId: string,
  userId: string,
  minLevel: "VIEWER" | "FULL"
): Promise<void> {
  const effective = await getUserFilePermission(slug, projectId, fileId, userId);
  if (WEIGHT[effective] < WEIGHT[minLevel]) {
    throw new AppError(403, "FORBIDDEN", "You do not have permission to perform this action on this file.");
  }
}

/**
 * Checks if the user is a project member (any role) or the PM.
 * Used for project-level access gates (e.g. list folders).
 */
export async function assertProjectMember(
  slug: string,
  projectId: string,
  userId: string
): Promise<void> {
  if ((await getApprovalRoleLevel(slug, projectId, userId)) !== "NONE") return;
  const roleIds = await getUserProjectRoles(slug, projectId, userId);
  if (roleIds.length === 0) {
    throw new AppError(403, "FORBIDDEN", "You are not a member of this project.");
  }
}

// ── Permission setters ────────────────────────────────────────────────────────

/** Resolves the human-readable role name for audit log entries. */
async function getRoleName(roleId: string): Promise<string> {
  const [role] = await db
    .select({ name: roles.name })
    .from(roles)
    .where(eq(roles.id, roleId))
    .limit(1);
  return role?.name ?? roleId;
}

/** Resolves the display name of a tenant user for audit log entries. */
async function getUserName(userId: string): Promise<string> {
  const [user] = await db
    .select({ name: tenantUsers.name })
    .from(tenantUsers)
    .where(eq(tenantUsers.id, userId))
    .limit(1);
  return user?.name ?? userId;
}

/**
 * Builds the human-readable path for a folder (e.g. "Drawings / Structural").
 */
async function buildFolderPath(slug: string, folderId: string): Promise<string> {
  const { projectFolders } = getTenantTables(slug);
  const parts: string[] = [];
  let current: string | null = folderId;

  while (current) {
    const [f] = await db
      .select({ name: projectFolders.name, parentId: projectFolders.parentId })
      .from(projectFolders)
      .where(eq(projectFolders.id, current))
      .limit(1);
    if (!f) break;
    parts.unshift(f.name);
    current = f.parentId;
  }
  return parts.join(" / ");
}

/**
 * Sets or updates the permission for a specific role on a folder.
 * Writes an audit log entry for the change.
 */
export async function setFolderRolePermission(
  slug: string,
  projectId: string,
  folderId: string,
  roleId: string,
  permission: PermissionLevel,
  setById: string
): Promise<void> {
  const { projectFolders, folderRolePermissions, permissionAuditLog } = getTenantTables(slug);

  const [folder] = await db
    .select({ name: projectFolders.name })
    .from(projectFolders)
    .where(eq(projectFolders.id, folderId))
    .limit(1);
  if (!folder) throw new AppError(404, "FOLDER_NOT_FOUND", "Folder not found.");

  // Read existing permission for audit diff
  const [existing] = await db
    .select({ permission: folderRolePermissions.permission })
    .from(folderRolePermissions)
    .where(and(eq(folderRolePermissions.folderId, folderId), eq(folderRolePermissions.roleId, roleId)))
    .limit(1);

  const previousPermission = existing?.permission ?? null;

  // Upsert
  if (existing) {
    await db
      .update(folderRolePermissions)
      .set({ permission, setById, setAt: new Date() })
      .where(and(eq(folderRolePermissions.folderId, folderId), eq(folderRolePermissions.roleId, roleId)));
  } else {
    await db.insert(folderRolePermissions).values({
      folderId,
      roleId,
      permission,
      setById,
    });
  }

  const [roleName, changedByName, entityPath] = await Promise.all([
    getRoleName(roleId),
    getUserName(setById),
    buildFolderPath(slug, folderId),
  ]);

  await db.insert(permissionAuditLog).values({
    projectId,
    entityType: "FOLDER",
    entityId: folderId,
    entityName: folder.name,
    entityPath,
    roleId,
    roleName,
    previousPermission,
    newPermission: permission,
    changeType: "SET",
    changedById: setById,
    changedByName,
  });
}

/**
 * Sets or updates the permission for a specific role on a file.
 * Writes an audit log entry for the change.
 */
export async function setFileRolePermission(
  slug: string,
  projectId: string,
  fileId: string,
  roleId: string,
  permission: PermissionLevel,
  setById: string
): Promise<void> {
  const { projectFiles, fileRolePermissions, permissionAuditLog } = getTenantTables(slug);

  const [file] = await db
    .select({ name: projectFiles.name, folderId: projectFiles.folderId })
    .from(projectFiles)
    .where(and(eq(projectFiles.id, fileId), eq(projectFiles.projectId, projectId)))
    .limit(1);
  if (!file) throw new AppError(404, "FILE_NOT_FOUND", "File not found.");

  const [existing] = await db
    .select({ permission: fileRolePermissions.permission })
    .from(fileRolePermissions)
    .where(and(eq(fileRolePermissions.fileId, fileId), eq(fileRolePermissions.roleId, roleId)))
    .limit(1);

  const previousPermission = existing?.permission ?? null;

  if (existing) {
    await db
      .update(fileRolePermissions)
      .set({ permission, setById, setAt: new Date() })
      .where(and(eq(fileRolePermissions.fileId, fileId), eq(fileRolePermissions.roleId, roleId)));
  } else {
    await db.insert(fileRolePermissions).values({ fileId, roleId, permission, setById });
  }

  const [roleName, changedByName] = await Promise.all([getRoleName(roleId), getUserName(setById)]);

  // Build file path: parent folder path + file name
  let entityPath = file.name;
  if (file.folderId) {
    const folderPath = await buildFolderPath(slug, file.folderId);
    entityPath = `${folderPath} / ${file.name}`;
  }

  await db.insert(permissionAuditLog).values({
    projectId,
    entityType: "FILE",
    entityId: fileId,
    entityName: file.name,
    entityPath,
    roleId,
    roleName,
    previousPermission,
    newPermission: permission,
    changeType: "SET",
    changedById: setById,
    changedByName,
  });
}

// ── Bulk push-down ────────────────────────────────────────────────────────────

/**
 * Pushes a permission for a role down to all descendant folders of `folderId`,
 * overriding whatever they currently have. Folders in `excludeFolderIds` are skipped
 * (along with their subtrees). Each overridden folder generates an audit entry.
 */
export async function pushDownFolderPermission(
  slug: string,
  projectId: string,
  folderId: string,
  roleId: string,
  permission: PermissionLevel,
  setById: string,
  excludeFolderIds: string[] = []
): Promise<void> {
  const { projectFolders } = getTenantTables(slug);

  // Collect all folders in this project
  const allFolders = await db
    .select({ id: projectFolders.id, parentId: projectFolders.parentId })
    .from(projectFolders)
    .where(eq(projectFolders.projectId, projectId));

  // BFS to collect descendant IDs (excluding the root itself)
  const descendants: string[] = [];
  const queue = allFolders.filter((f) => f.parentId === folderId).map((f) => f.id);

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (excludeFolderIds.includes(current)) continue; // skip excluded subtree
    descendants.push(current);
    allFolders.filter((f) => f.parentId === current).forEach((f) => queue.push(f.id));
  }

  for (const childId of descendants) {
    await setFolderRolePermission(slug, projectId, childId, roleId, permission, setById);
    // Override the audit changeType to BULK_PUSH_DOWN for descendants
    const { permissionAuditLog } = getTenantTables(slug);
    await db
      .update(permissionAuditLog)
      .set({ changeType: "BULK_PUSH_DOWN" })
      .where(
        and(
          eq(permissionAuditLog.entityId, childId),
          eq(permissionAuditLog.roleId, roleId),
          eq(permissionAuditLog.changedById, setById)
        )
      );
  }
}

// ── Inheritance toggle ────────────────────────────────────────────────────────

/**
 * Toggles the stopInheritance flag on a folder.
 * Writes an audit log entry for the change (INHERITANCE_STOPPED or INHERITANCE_RESUMED).
 */
export async function toggleFolderInheritance(
  slug: string,
  projectId: string,
  folderId: string,
  stopInheritance: boolean,
  userId: string
): Promise<void> {
  const { projectFolders, permissionAuditLog } = getTenantTables(slug);

  const [folder] = await db
    .select({ name: projectFolders.name })
    .from(projectFolders)
    .where(and(eq(projectFolders.id, folderId), eq(projectFolders.projectId, projectId)))
    .limit(1);
  if (!folder) throw new AppError(404, "FOLDER_NOT_FOUND", "Folder not found.");

  await db
    .update(projectFolders)
    .set({ stopInheritance })
    .where(eq(projectFolders.id, folderId));

  const [changedByName, entityPath] = await Promise.all([getUserName(userId), buildFolderPath(slug, folderId)]);

  await db.insert(permissionAuditLog).values({
    projectId,
    entityType: "FOLDER",
    entityId: folderId,
    entityName: folder.name,
    entityPath,
    roleId: "SYSTEM",
    roleName: "All Roles",
    previousPermission: null,
    newPermission: stopInheritance ? "NONE" : "NOT_SET",
    changeType: stopInheritance ? "INHERITANCE_STOPPED" : "INHERITANCE_RESUMED",
    changedById: userId,
    changedByName,
  });
}

// ── Getters for the UI permission editor ─────────────────────────────────────

/** Returns all role-permission rows for a folder (for the permission editor UI). */
export async function getFolderRolePermissions(slug: string, folderId: string) {
  const { folderRolePermissions } = getTenantTables(slug);
  return db
    .select()
    .from(folderRolePermissions)
    .where(eq(folderRolePermissions.folderId, folderId));
}

/** Returns all role-permission rows for a file (for the permission editor UI). */
export async function getFileRolePermissions(slug: string, fileId: string) {
  const { fileRolePermissions } = getTenantTables(slug);
  return db
    .select()
    .from(fileRolePermissions)
    .where(eq(fileRolePermissions.fileId, fileId));
}

/**
 * Returns the full permission matrix for a folder — all system roles with their
 * raw permission (NOT_SET if no row exists) and the resolved effective permission.
 * Used by the permission editor to render the grid.
 */
export async function getFolderPermissionMatrix(slug: string, tenantId: string, projectId: string, folderId: string) {
  const allRoles = await db
    .select({ id: roles.id, name: roles.name })
    .from(roles)
    .where(or(isNull(roles.tenantId), eq(roles.tenantId, tenantId)));
  const { projectFolders, folderRolePermissions } = getTenantTables(slug);

  const [folder] = await db
    .select({ stopInheritance: projectFolders.stopInheritance })
    .from(projectFolders)
    .where(eq(projectFolders.id, folderId))
    .limit(1);

  const rows = await db
    .select()
    .from(folderRolePermissions)
    .where(eq(folderRolePermissions.folderId, folderId));

  const rowMap = new Map(rows.map((r) => [r.roleId, r]));

  return {
    stopInheritance: folder?.stopInheritance ?? false,
    roles: await Promise.all(
      allRoles.map(async (role) => {
        const row = rowMap.get(role.id);
        const raw = (row?.permission ?? "NOT_SET") as PermissionLevel;
        const resolved = await resolveFolderPermission(slug, folderId, role.id);
        return {
          roleId: role.id,
          roleName: role.name,
          permission: raw,
          resolvedPermission: resolved,
          setById: row?.setById ?? null,
          setAt: row?.setAt ?? null,
        };
      })
    ),
  };
}
