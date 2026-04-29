/**
 * src/services/documentService.ts
 *
 * Manages project document stores: folder trees, file metadata, and S3 presigned URLs.
 *
 * S3 key convention:
 *   tenant-{slug}/projects/{projectId}/{folderPath}/{fileName}
 *
 * Folders are represented by their S3 prefix (trailing slash).
 * File bytes live exclusively in S3; this service manages the DB metadata index.
 */

import { eq, and, inArray } from "drizzle-orm";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { db } from "../config/database";
import { templates, templateFolders } from "../db/schema";
import { getTenantTables } from "../db/tenantSchema";
import { s3Client } from "../config/s3";
import { env } from "../config/env";
import { AppError } from "../middleware/errorHandler";

// ── Permission helper ─────────────────────────────────────────────────────────

export type DocPermission = "canView" | "canUpload" | "canDownload";

export async function assertDocPermission(
  slug: string,
  projectId: string,
  userId: string,
  isAdmin: boolean,
  permission: DocPermission
): Promise<void> {
  if (isAdmin) return;

  const { projects, projectMembers } = getTenantTables(slug);

  const [proj] = await db
    .select({ assignedPmId: projects.assignedPmId })
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1);

  if (!proj) throw new AppError(404, "PROJECT_NOT_FOUND", "Project not found.");
  if (proj.assignedPmId === userId) return;

  const [member] = await db
    .select()
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)))
    .limit(1);

  if (!member || !member[permission]) {
    throw new AppError(403, "FORBIDDEN", "You do not have permission to perform this action on project documents.");
  }
}

// ── S3 key helpers ────────────────────────────────────────────────────────────

function rootPrefix(slug: string, projectId: string): string {
  return `tenant-${slug}/projects/${projectId}/`;
}

function folderS3Key(slug: string, projectId: string, parentKey: string | null, name: string): string {
  const base = parentKey ?? rootPrefix(slug, projectId);
  return `${base}${name}/`;
}

// ── Template application ──────────────────────────────────────────────────────

interface TemplateFolderFlat {
  id: string;
  parentId: string | null;
  name: string;
  sortOrder: number;
}

async function applyFolderNode(
  slug: string,
  projectId: string,
  userId: string,
  tmplFolders: TemplateFolderFlat[],
  tmplFolderId: string,
  parentDbId: string | null,
  parentS3Key: string | null
): Promise<void> {
  const { projectFolders } = getTenantTables(slug);
  const tmplFolder = tmplFolders.find((f) => f.id === tmplFolderId)!;
  const s3Key = folderS3Key(slug, projectId, parentS3Key, tmplFolder.name);

  const [inserted] = await db
    .insert(projectFolders)
    .values({ projectId, name: tmplFolder.name, parentId: parentDbId, s3Key, createdById: userId })
    .returning({ id: projectFolders.id });

  const children = tmplFolders.filter((f) => f.parentId === tmplFolderId);
  for (const child of children) {
    await applyFolderNode(slug, projectId, userId, tmplFolders, child.id, inserted.id, s3Key);
  }
}

export async function applyTemplate(
  slug: string,
  projectId: string,
  templateId: string,
  userId: string
): Promise<void> {
  const [tmpl] = await db.select({ id: templates.id }).from(templates).where(eq(templates.id, templateId)).limit(1);
  if (!tmpl) throw new AppError(404, "TEMPLATE_NOT_FOUND", `Template "${templateId}" not found.`);

  const tmplFolders = await db
    .select()
    .from(templateFolders)
    .where(eq(templateFolders.templateId, templateId));

  const roots = tmplFolders.filter((f) => f.parentId === null);
  for (const root of roots) {
    await applyFolderNode(slug, projectId, userId, tmplFolders, root.id, null, null);
  }
}

// ── Folder management ─────────────────────────────────────────────────────────

export async function getFolderTree(slug: string, projectId: string) {
  const { projectFolders } = getTenantTables(slug);
  const rows = await db
    .select()
    .from(projectFolders)
    .where(eq(projectFolders.projectId, projectId));
  return rows;
}

export async function createFolder(
  slug: string,
  projectId: string,
  name: string,
  parentId: string | null,
  userId: string
) {
  const { projectFolders } = getTenantTables(slug);

  let parentS3Key: string | null = null;
  if (parentId) {
    const [parent] = await db
      .select({ s3Key: projectFolders.s3Key })
      .from(projectFolders)
      .where(and(eq(projectFolders.id, parentId), eq(projectFolders.projectId, projectId)))
      .limit(1);
    if (!parent) throw new AppError(404, "FOLDER_NOT_FOUND", "Parent folder not found.");
    parentS3Key = parent.s3Key;
  }

  const s3Key = folderS3Key(slug, projectId, parentS3Key, name.trim());

  const [folder] = await db
    .insert(projectFolders)
    .values({ projectId, name: name.trim(), parentId, s3Key, createdById: userId })
    .returning();

  return folder;
}

export async function deleteFolder(slug: string, projectId: string, folderId: string): Promise<void> {
  const { projectFolders, projectFiles } = getTenantTables(slug);

  // Collect this folder and all descendants
  const allFolders = await db
    .select({ id: projectFolders.id, parentId: projectFolders.parentId })
    .from(projectFolders)
    .where(eq(projectFolders.projectId, projectId));

  const folderIds = collectDescendantIds(allFolders, folderId);

  // Delete all files in these folders from S3 then DB
  const files = await db
    .select({ id: projectFiles.id, s3Key: projectFiles.s3Key })
    .from(projectFiles)
    .where(and(eq(projectFiles.projectId, projectId), inArray(projectFiles.folderId, folderIds)));

  for (const file of files) {
    await db.update(projectFiles).set({ status: "DELETING" }).where(eq(projectFiles.id, file.id));
    try {
      await s3Client.send(new DeleteObjectCommand({ Bucket: env.AWS_S3_BUCKET, Key: file.s3Key }));
    } catch { /* ignore S3 errors during folder delete — record will be cleaned up */ }
    await db.delete(projectFiles).where(eq(projectFiles.id, file.id));
  }

  // Delete folder records (children first via reverse order)
  for (const id of [...folderIds].reverse()) {
    await db.delete(projectFolders).where(eq(projectFolders.id, id));
  }
}

function collectDescendantIds(
  folders: { id: string; parentId: string | null }[],
  rootId: string
): string[] {
  const ids: string[] = [rootId];
  for (const f of folders.filter((x) => x.parentId === rootId)) {
    ids.push(...collectDescendantIds(folders, f.id));
  }
  return ids;
}

// ── File management ───────────────────────────────────────────────────────────

export async function getFiles(slug: string, projectId: string, folderId?: string) {
  const { projectFiles } = getTenantTables(slug);
  const condition = folderId
    ? and(eq(projectFiles.projectId, projectId), eq(projectFiles.folderId, folderId))
    : eq(projectFiles.projectId, projectId);
  return db.select().from(projectFiles).where(condition);
}

export async function createUploadUrl(
  slug: string,
  projectId: string,
  folderId: string | null,
  fileName: string,
  mimeType: string,
  userId: string
) {
  const { projectFolders, projectFiles } = getTenantTables(slug);

  let folderS3KeyVal: string | null = null;
  if (folderId) {
    const [folder] = await db
      .select({ s3Key: projectFolders.s3Key })
      .from(projectFolders)
      .where(and(eq(projectFolders.id, folderId), eq(projectFolders.projectId, projectId)))
      .limit(1);
    if (!folder) throw new AppError(404, "FOLDER_NOT_FOUND", "Folder not found.");
    folderS3KeyVal = folder.s3Key;
  }

  const base = folderS3KeyVal ?? rootPrefix(slug, projectId);
  const s3Key = `${base}${Date.now()}_${fileName.replace(/[^a-zA-Z0-9._-]/g, "_")}`;

  const [file] = await db
    .insert(projectFiles)
    .values({ projectId, folderId, name: fileName, s3Key, mimeType, status: "UPLOADING", uploadedById: userId })
    .returning();

  const command = new PutObjectCommand({
    Bucket: env.AWS_S3_BUCKET,
    Key: s3Key,
    ContentType: mimeType,
  });
  const uploadUrl = await getSignedUrl(s3Client, command, { expiresIn: 900 }); // 15 min

  return { fileId: file.id, s3Key, uploadUrl };
}

export async function confirmUpload(
  slug: string,
  projectId: string,
  fileId: string,
  sizeBytes: number
) {
  const { projectFiles } = getTenantTables(slug);
  const [file] = await db
    .select()
    .from(projectFiles)
    .where(and(eq(projectFiles.id, fileId), eq(projectFiles.projectId, projectId)))
    .limit(1);
  if (!file) throw new AppError(404, "FILE_NOT_FOUND", "File not found.");

  const [updated] = await db
    .update(projectFiles)
    .set({ status: "AVAILABLE", sizeBytes, uploadedAt: new Date() })
    .where(eq(projectFiles.id, fileId))
    .returning();

  return updated;
}

export async function createDownloadUrl(
  slug: string,
  projectId: string,
  fileId: string
) {
  const { projectFiles } = getTenantTables(slug);
  const [file] = await db
    .select()
    .from(projectFiles)
    .where(and(eq(projectFiles.id, fileId), eq(projectFiles.projectId, projectId)))
    .limit(1);
  if (!file) throw new AppError(404, "FILE_NOT_FOUND", "File not found.");
  if (file.status !== "AVAILABLE") throw new AppError(409, "FILE_NOT_READY", "File is not yet available.");

  const command = new GetObjectCommand({
    Bucket: env.AWS_S3_BUCKET,
    Key: file.s3Key,
    ResponseContentDisposition: `attachment; filename="${file.name}"`,
  });
  const downloadUrl = await getSignedUrl(s3Client, command, { expiresIn: 3600 }); // 1 hour

  return { downloadUrl, expiresIn: 3600 };
}

export async function deleteFile(slug: string, projectId: string, fileId: string): Promise<void> {
  const { projectFiles } = getTenantTables(slug);
  const [file] = await db
    .select()
    .from(projectFiles)
    .where(and(eq(projectFiles.id, fileId), eq(projectFiles.projectId, projectId)))
    .limit(1);
  if (!file) throw new AppError(404, "FILE_NOT_FOUND", "File not found.");

  await db.update(projectFiles).set({ status: "DELETING" }).where(eq(projectFiles.id, fileId));
  await s3Client.send(new DeleteObjectCommand({ Bucket: env.AWS_S3_BUCKET, Key: file.s3Key }));
  await db.delete(projectFiles).where(eq(projectFiles.id, fileId));
}
