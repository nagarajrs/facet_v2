/**
 * src/services/templateService.ts
 *
 * CRUD for document-store templates and their folder trees.
 *
 * Platform templates: tenantId = null, created by a Xovo admin.
 * Tenant templates:   tenantId = <id>, created by a tenant user; visible only
 *                     to that tenant (and platform admins who can see all).
 */

import { eq, isNull, or, asc } from "drizzle-orm";
import { db } from "../config/database";
import { templates, templateFolders, tenants } from "../db/schema";
import { AppError } from "../middleware/errorHandler";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface FolderNode {
  id: string;
  name: string;
  parentId: string | null;
  sortOrder: number;
  children: FolderNode[];
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function buildTree(
  folders: { id: string; name: string; parentId: string | null; sortOrder: number }[],
  parentId: string | null = null
): FolderNode[] {
  return folders
    .filter((f) => f.parentId === parentId)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((f) => ({ ...f, children: buildTree(folders, f.id) }));
}

function collectDescendantIds(
  folders: { id: string; parentId: string | null }[],
  rootId: string
): string[] {
  const ids: string[] = [rootId];
  const children = folders.filter((f) => f.parentId === rootId);
  for (const child of children) {
    ids.push(...collectDescendantIds(folders, child.id));
  }
  return ids;
}

// ── Template CRUD ─────────────────────────────────────────────────────────────

/** List all platform templates + all tenant-private templates (admin view). */
export async function listAllTemplates() {
  const rows = await db
    .select({
      id: templates.id,
      name: templates.name,
      description: templates.description,
      tenantId: templates.tenantId,
      tenantName: tenants.name,
      createdAt: templates.createdAt,
    })
    .from(templates)
    .leftJoin(tenants, eq(templates.tenantId, tenants.id))
    .orderBy(asc(templates.createdAt));

  return rows;
}

/** List templates visible to a specific tenant: platform templates + their own. */
export async function listTemplatesForTenant(tenantId: string) {
  const rows = await db
    .select()
    .from(templates)
    .where(or(isNull(templates.tenantId), eq(templates.tenantId, tenantId)))
    .orderBy(asc(templates.createdAt));
  return rows;
}

export async function getTemplateWithTree(id: string) {
  const [tmpl] = await db.select().from(templates).where(eq(templates.id, id)).limit(1);
  if (!tmpl) throw new AppError(404, "TEMPLATE_NOT_FOUND", `Template "${id}" not found.`);

  const folders = await db
    .select()
    .from(templateFolders)
    .where(eq(templateFolders.templateId, id))
    .orderBy(asc(templateFolders.sortOrder));

  return { ...tmpl, folderTree: buildTree(folders) };
}

export async function createPlatformTemplate(
  name: string,
  description: string | undefined,
  adminId: string
) {
  const [row] = await db
    .insert(templates)
    .values({ name: name.trim(), description: description?.trim() ?? null, tenantId: null, createdByAdminId: adminId })
    .returning();
  return getTemplateWithTree(row.id);
}

export async function createTenantTemplate(
  name: string,
  description: string | undefined,
  tenantId: string
) {
  const [row] = await db
    .insert(templates)
    .values({ name: name.trim(), description: description?.trim() ?? null, tenantId, createdByAdminId: null })
    .returning();
  return getTemplateWithTree(row.id);
}

export async function updateTemplate(
  id: string,
  name?: string,
  description?: string | null
) {
  const [existing] = await db.select({ id: templates.id }).from(templates).where(eq(templates.id, id)).limit(1);
  if (!existing) throw new AppError(404, "TEMPLATE_NOT_FOUND", `Template "${id}" not found.`);

  await db
    .update(templates)
    .set({
      ...(name !== undefined && { name: name.trim() }),
      ...(description !== undefined && { description: description?.trim() ?? null }),
    })
    .where(eq(templates.id, id));

  return getTemplateWithTree(id);
}

export async function deleteTemplate(id: string) {
  const [existing] = await db.select({ id: templates.id }).from(templates).where(eq(templates.id, id)).limit(1);
  if (!existing) throw new AppError(404, "TEMPLATE_NOT_FOUND", `Template "${id}" not found.`);
  await db.delete(templates).where(eq(templates.id, id));
}

// ── Folder management ─────────────────────────────────────────────────────────

export async function addFolder(
  templateId: string,
  name: string,
  parentId: string | null,
  sortOrder: number
) {
  const [existing] = await db.select({ id: templates.id }).from(templates).where(eq(templates.id, templateId)).limit(1);
  if (!existing) throw new AppError(404, "TEMPLATE_NOT_FOUND", `Template "${templateId}" not found.`);

  if (parentId) {
    const [parent] = await db
      .select({ id: templateFolders.id })
      .from(templateFolders)
      .where(eq(templateFolders.id, parentId))
      .limit(1);
    if (!parent) throw new AppError(404, "FOLDER_NOT_FOUND", `Parent folder "${parentId}" not found.`);
  }

  await db.insert(templateFolders).values({
    templateId,
    name: name.trim(),
    parentId: parentId ?? null,
    sortOrder,
  });

  return getTemplateWithTree(templateId);
}

export async function renameFolder(templateId: string, folderId: string, name: string) {
  await db
    .update(templateFolders)
    .set({ name: name.trim() })
    .where(eq(templateFolders.id, folderId));
  return getTemplateWithTree(templateId);
}

export async function deleteFolder(templateId: string, folderId: string) {
  const allFolders = await db
    .select({ id: templateFolders.id, parentId: templateFolders.parentId })
    .from(templateFolders)
    .where(eq(templateFolders.templateId, templateId));

  const ids = collectDescendantIds(allFolders, folderId);

  for (const id of ids) {
    await db.delete(templateFolders).where(eq(templateFolders.id, id));
  }

  return getTemplateWithTree(templateId);
}
