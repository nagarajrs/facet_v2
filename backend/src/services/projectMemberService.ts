/**
 * src/services/projectMemberService.ts
 *
 * Project member management under the v3 role-based permission model.
 *
 * A user may hold multiple roles on the same project (one row per role).
 * UNIQUE(project_id, user_id, role_id) prevents duplicate role assignments.
 * The PM bypass (projects.assignedPmId) is enforced in permissionService — not here.
 *
 * The "Client" role is locked: once assigned it cannot be changed, and
 * client membership is managed through the clientInviteService instead.
 */

import { eq, and, inArray, or, isNull } from "drizzle-orm";
import { db } from "../config/database";
import { roles, tenantUsers } from "../db/schema";
import { getTenantTables } from "../db/tenantSchema";
import { AppError } from "../middleware/errorHandler";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface MemberRow {
  /** project_members.id */
  id: string;
  projectId: string;
  userId: string;
  userName: string;
  userEmail: string;
  roleId: string;
  roleName: string;
  addedById: string;
  addedAt: Date;
}

export interface UserMembership {
  userId: string;
  userName: string;
  userEmail: string;
  roles: Array<{ memberId: string; roleId: string; roleName: string; addedById: string; addedAt: Date }>;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const CLIENT_ROLE_NAME = "Client";

async function getClientRoleId(): Promise<string | null> {
  const [row] = await db
    .select({ id: roles.id })
    .from(roles)
    .where(and(eq(roles.name, CLIENT_ROLE_NAME), isNull(roles.tenantId)))
    .limit(1);
  return row?.id ?? null;
}

/** Scoped to roles visible to this tenant (system roles + their own custom roles). */
async function getRoleByIdForTenant(roleId: string, tenantId: string): Promise<{ id: string; name: string } | null> {
  const [row] = await db
    .select({ id: roles.id, name: roles.name })
    .from(roles)
    .where(and(eq(roles.id, roleId), or(isNull(roles.tenantId), eq(roles.tenantId, tenantId))))
    .limit(1);
  return row ?? null;
}

// ── Queries ───────────────────────────────────────────────────────────────────

/**
 * Returns all project_members rows with user and role details.
 * Client members (invited externally) are included — use isClient to identify them.
 */
export async function listMembers(slug: string, projectId: string): Promise<MemberRow[]> {
  const { projectMembers } = getTenantTables(slug);

  const rows = await db
    .select({
      id: projectMembers.id,
      projectId: projectMembers.projectId,
      userId: projectMembers.userId,
      userName: tenantUsers.name,
      userEmail: tenantUsers.email,
      roleId: projectMembers.roleId,
      addedById: projectMembers.addedById,
      addedAt: projectMembers.addedAt,
    })
    .from(projectMembers)
    .innerJoin(tenantUsers, eq(projectMembers.userId, tenantUsers.id))
    .where(eq(projectMembers.projectId, projectId));

  // Join role names
  const roleIds = [...new Set(rows.map((r) => r.roleId).filter(Boolean))];
  const roleRows = roleIds.length
    ? await db.select({ id: roles.id, name: roles.name }).from(roles).where(inArray(roles.id, roleIds))
    : [];
  const roleNameMap = new Map(roleRows.map((r) => [r.id, r.name]));

  return rows.map((r) => ({
    ...r,
    roleName: roleNameMap.get(r.roleId) ?? r.roleId,
  }));
}

/**
 * Grouped view: returns one entry per user with an array of all their roles on the project.
 */
export async function listMembersGrouped(slug: string, projectId: string): Promise<UserMembership[]> {
  const flat = await listMembers(slug, projectId);
  const map = new Map<string, UserMembership>();

  for (const row of flat) {
    if (!map.has(row.userId)) {
      map.set(row.userId, {
        userId: row.userId,
        userName: row.userName,
        userEmail: row.userEmail,
        roles: [],
      });
    }
    map.get(row.userId)!.roles.push({
      memberId: row.id,
      roleId: row.roleId,
      roleName: row.roleName,
      addedById: row.addedById,
      addedAt: row.addedAt,
    });
  }

  return [...map.values()];
}

/**
 * Returns all roleIds assigned to a user on a project (used by permissionService).
 */
export async function getUserRoles(slug: string, projectId: string, userId: string): Promise<string[]> {
  const { projectMembers } = getTenantTables(slug);
  const rows = await db
    .select({ roleId: projectMembers.roleId })
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)));
  return rows.map((r) => r.roleId);
}

// ── Mutations ─────────────────────────────────────────────────────────────────

/**
 * Adds a user to a project with a specific role.
 * Throws 409 if the user already has this exact role on the project.
 * Client role is blocked here — use clientInviteService.inviteClient instead.
 */
export async function addMember(
  slug: string,
  projectId: string,
  userId: string,
  roleId: string,
  addedById: string,
  tenantId: string
): Promise<MemberRow> {
  const { projectMembers, projects } = getTenantTables(slug);

  const [proj] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1);
  if (!proj) throw new AppError(404, "PROJECT_NOT_FOUND", "Project not found.");

  const [user] = await db
    .select({ id: tenantUsers.id })
    .from(tenantUsers)
    .where(and(eq(tenantUsers.id, userId), eq(tenantUsers.tenantId, tenantId)))
    .limit(1);
  if (!user) throw new AppError(404, "USER_NOT_FOUND", "User not found.");

  const role = await getRoleByIdForTenant(roleId, tenantId);
  if (!role) throw new AppError(404, "ROLE_NOT_FOUND", "Role not found.");
  if (role.name === CLIENT_ROLE_NAME) {
    throw new AppError(400, "USE_INVITE_FLOW", "Client members must be added via the client invitation flow.");
  }

  const [existing] = await db
    .select({ id: projectMembers.id })
    .from(projectMembers)
    .where(
      and(
        eq(projectMembers.projectId, projectId),
        eq(projectMembers.userId, userId),
        eq(projectMembers.roleId, roleId)
      )
    )
    .limit(1);
  if (existing) {
    throw new AppError(409, "ALREADY_MEMBER", "This user already has this role on the project.");
  }

  const [inserted] = await db
    .insert(projectMembers)
    .values({ projectId, userId, roleId, addedById })
    .returning({ id: projectMembers.id });

  const all = await listMembers(slug, projectId);
  return all.find((m) => m.id === inserted.id)!;
}

/**
 * Removes a single project_members row (one role assignment).
 * Client role membership cannot be removed here — revoke via clientInviteService.
 */
export async function removeMember(slug: string, projectId: string, memberId: string): Promise<void> {
  const { projectMembers } = getTenantTables(slug);

  const [existing] = await db
    .select({ id: projectMembers.id, roleId: projectMembers.roleId })
    .from(projectMembers)
    .where(and(eq(projectMembers.id, memberId), eq(projectMembers.projectId, projectId)))
    .limit(1);

  if (!existing) throw new AppError(404, "MEMBER_NOT_FOUND", "Project member not found.");

  const clientRoleId = await getClientRoleId();
  if (clientRoleId && existing.roleId === clientRoleId) {
    throw new AppError(400, "USE_REVOKE_FLOW", "Client members must be removed via the client invitation revoke flow.");
  }

  await db.delete(projectMembers).where(eq(projectMembers.id, memberId));
}

/**
 * Removes all role assignments for a user on a project (for bulk removal).
 * Does not affect Client role rows.
 */
export async function removeAllMemberRoles(slug: string, projectId: string, userId: string): Promise<void> {
  const { projectMembers } = getTenantTables(slug);
  const clientRoleId = await getClientRoleId();

  const rows = await db
    .select({ id: projectMembers.id, roleId: projectMembers.roleId })
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)));

  const toDelete = rows
    .filter((r) => r.roleId !== clientRoleId)
    .map((r) => r.id);

  if (toDelete.length) {
    await db.delete(projectMembers).where(inArray(projectMembers.id, toDelete));
  }
}
