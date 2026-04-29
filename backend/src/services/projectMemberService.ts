/**
 * src/services/projectMemberService.ts
 *
 * CRUD for project members and their per-user document permissions.
 * Tenant admins and the assigned PM always have full access regardless of this table.
 */

import { eq, and } from "drizzle-orm";
import { db } from "../config/database";
import { tenantUsers } from "../db/schema";
import { getTenantTables } from "../db/tenantSchema";
import { AppError } from "../middleware/errorHandler";

export interface MemberWithUser {
  id: string;
  projectId: string;
  userId: string;
  userName: string;
  userEmail: string;
  canView: boolean;
  canUpload: boolean;
  canDownload: boolean;
  addedById: string;
  addedAt: Date;
}

export async function listMembers(slug: string, projectId: string): Promise<MemberWithUser[]> {
  const { projectMembers } = getTenantTables(slug);

  const rows = await db
    .select({
      id: projectMembers.id,
      projectId: projectMembers.projectId,
      userId: projectMembers.userId,
      userName: tenantUsers.name,
      userEmail: tenantUsers.email,
      canView: projectMembers.canView,
      canUpload: projectMembers.canUpload,
      canDownload: projectMembers.canDownload,
      addedById: projectMembers.addedById,
      addedAt: projectMembers.addedAt,
    })
    .from(projectMembers)
    .innerJoin(tenantUsers, eq(projectMembers.userId, tenantUsers.id))
    .where(eq(projectMembers.projectId, projectId));

  return rows;
}

export async function addMember(
  slug: string,
  projectId: string,
  userId: string,
  canView: boolean,
  canUpload: boolean,
  canDownload: boolean,
  addedById: string
): Promise<MemberWithUser> {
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
    .where(eq(tenantUsers.id, userId))
    .limit(1);
  if (!user) throw new AppError(404, "USER_NOT_FOUND", "User not found.");

  const [existing] = await db
    .select({ id: projectMembers.id })
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)))
    .limit(1);
  if (existing) throw new AppError(409, "ALREADY_MEMBER", "User is already a member of this project.");

  await db.insert(projectMembers).values({
    projectId,
    userId,
    canView,
    canUpload,
    canDownload,
    addedById,
  });

  const [result] = await listMembers(slug, projectId).then((ms) => ms.filter((m) => m.userId === userId));
  return result;
}

export async function updateMember(
  slug: string,
  projectId: string,
  memberId: string,
  canView: boolean,
  canUpload: boolean,
  canDownload: boolean
): Promise<MemberWithUser> {
  const { projectMembers } = getTenantTables(slug);

  const [existing] = await db
    .select({ id: projectMembers.id, userId: projectMembers.userId })
    .from(projectMembers)
    .where(and(eq(projectMembers.id, memberId), eq(projectMembers.projectId, projectId)))
    .limit(1);
  if (!existing) throw new AppError(404, "MEMBER_NOT_FOUND", "Project member not found.");

  await db
    .update(projectMembers)
    .set({ canView, canUpload, canDownload })
    .where(eq(projectMembers.id, memberId));

  const members = await listMembers(slug, projectId);
  return members.find((m) => m.id === memberId)!;
}

export async function removeMember(slug: string, projectId: string, memberId: string): Promise<void> {
  const { projectMembers } = getTenantTables(slug);

  const [existing] = await db
    .select({ id: projectMembers.id })
    .from(projectMembers)
    .where(and(eq(projectMembers.id, memberId), eq(projectMembers.projectId, projectId)))
    .limit(1);
  if (!existing) throw new AppError(404, "MEMBER_NOT_FOUND", "Project member not found.");

  await db.delete(projectMembers).where(eq(projectMembers.id, memberId));
}
