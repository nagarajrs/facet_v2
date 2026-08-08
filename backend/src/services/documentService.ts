/**
 * src/services/documentService.ts
 *
 * Manages project document stores: folder trees, versioned file metadata, and S3 presigned URLs.
 *
 * S3 key convention:
 *   tenant-{slug}/projects/{projectId}/{folderPath}/{timestamp}_{safeFileName}
 *
 * Folders are represented by their S3 prefix (trailing slash).
 * File bytes live exclusively in S3; this service manages the DB metadata index.
 * Each upload creates a new project_file_versions record; project_files is the container entity.
 */

import { eq, and, inArray, desc, sql } from "drizzle-orm";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  CopyObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { db } from "../config/database";
import { templates, templateFolders } from "../db/schema";
import { getTenantTables } from "../db/tenantSchema";
import { s3Client } from "../config/s3";
import { env } from "../config/env";
import { AppError } from "../middleware/errorHandler";
import {
  assertProjectMember,
  assertFolderAccess,
  assertFileAccess,
  getUserFolderPermissionsForProject,
  getUserFilePermission,
} from "./permissionService";

// ── Upload constraints ────────────────────────────────────────────────────────
// Extension-based (not MIME-based) since CAD files (DWG/DXF) commonly report as
// application/octet-stream — the client-supplied mimeType is no more trustworthy
// than the filename extension, so extension checking is equally rigorous and
// avoids false rejections of legitimate architecture-firm file types.

export const ALLOWED_DOCUMENT_EXTENSIONS: readonly string[] = [
  "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx",
  "jpg", "jpeg", "png", "gif", "webp",
  "dwg", "dxf",
];

export const MAX_DOCUMENT_BYTES = 100 * 1024 * 1024; // 100 MB

function getExtension(fileName: string): string {
  const idx = fileName.lastIndexOf(".");
  return idx === -1 ? "" : fileName.slice(idx + 1).toLowerCase();
}

function assertAllowedExtension(fileName: string): void {
  if (!ALLOWED_DOCUMENT_EXTENSIONS.includes(getExtension(fileName))) {
    throw new AppError(
      400,
      "INVALID_FILE_TYPE",
      `File type not allowed. Allowed types: ${ALLOWED_DOCUMENT_EXTENSIONS.join(", ")}.`
    );
  }
}

async function assertWithinSizeLimit(
  sizeBytes: number,
  cleanup: () => Promise<void>
): Promise<void> {
  if (sizeBytes > MAX_DOCUMENT_BYTES) {
    await cleanup().catch(() => {});
    throw new AppError(
      400,
      "FILE_TOO_LARGE",
      `File exceeds the ${MAX_DOCUMENT_BYTES / (1024 * 1024)} MB limit.`
    );
  }
}

// ── Permission helper ─────────────────────────────────────────────────────────

export type DocPermission = "canView" | "canUpload" | "canDownload";

/**
 * Checks that the user may perform the given document action.
 *
 * Tenant admins bypass all checks.
 * PM bypass is applied inside assertFolderAccess / assertFileAccess.
 *
 * When resourceId + resourceType are supplied the check is scoped to that
 * specific folder or file; otherwise only project membership is verified.
 */
export async function assertDocPermission(
  slug: string,
  projectId: string,
  userId: string,
  isAdmin: boolean,
  permission: DocPermission,
  resourceId?: string | null,
  resourceType?: "FOLDER" | "FILE"
): Promise<void> {
  if (isAdmin) return;

  const minLevel: "VIEWER" | "FULL" = permission === "canView" ? "VIEWER" : "FULL";

  if (resourceId && resourceType === "FOLDER") {
    return assertFolderAccess(slug, projectId, resourceId, userId, minLevel);
  }
  if (resourceId && resourceType === "FILE") {
    return assertFileAccess(slug, projectId, resourceId, userId, minLevel);
  }

  // No specific resource — verify the user is a project member at all.
  return assertProjectMember(slug, projectId, userId);
}

// ── S3 key helpers ────────────────────────────────────────────────────────────

function rootPrefix(slug: string, projectId: string): string {
  return `tenant-${slug}/projects/${projectId}/`;
}

function folderS3Key(slug: string, projectId: string, parentKey: string | null, name: string): string {
  const base = parentKey ?? rootPrefix(slug, projectId);
  return `${base}${name}/`;
}

function fileVersionS3Key(folderKeyOrRoot: string, fileName: string): string {
  const safe = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  return `${folderKeyOrRoot}${Date.now()}_${safe}`;
}

// ── Template application ──────────────────────────────────────────────────────

interface TemplateFolderFlat {
  id: string;
  parentId: string | null;
  name: string;
  sortOrder: number;
  tags: string[];
  documentType: string | null;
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
    .values({
      projectId,
      name: tmplFolder.name,
      parentId: parentDbId,
      s3Key,
      tags: tmplFolder.tags ?? [],
      documentType: tmplFolder.documentType ?? null,
      createdById: userId,
    })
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

  const tmplFolderRows = await db
    .select()
    .from(templateFolders)
    .where(eq(templateFolders.templateId, templateId));

  const tmplFolders: TemplateFolderFlat[] = tmplFolderRows.map((f) => ({
    id: f.id,
    parentId: f.parentId,
    name: f.name,
    sortOrder: f.sortOrder,
    tags: (f as any).tags ?? [],
    documentType: (f as any).documentType ?? null,
  }));

  const roots = tmplFolders.filter((f) => f.parentId === null);
  for (const root of roots) {
    await applyFolderNode(slug, projectId, userId, tmplFolders, root.id, null, null);
  }
}

// ── Folder management ─────────────────────────────────────────────────────────

/**
 * Returns the project's folder tree, filtered to folders the user has at least
 * some access to (NONE-permission folders are hidden entirely, not just their
 * contents), with each folder annotated with the user's resolved permission.
 */
export async function getFolderTree(slug: string, projectId: string, userId: string, isAdmin: boolean) {
  const { projectFolders } = getTenantTables(slug);
  const allFolders = await db.select().from(projectFolders).where(eq(projectFolders.projectId, projectId));

  if (isAdmin) {
    return allFolders.map((f) => ({ ...f, myPermission: "FULL" as const }));
  }

  const permMap = await getUserFolderPermissionsForProject(slug, projectId, userId);
  return allFolders
    .filter((f) => (permMap.get(f.id) ?? "NONE") !== "NONE")
    .map((f) => ({ ...f, myPermission: permMap.get(f.id) ?? "NONE" }));
}

export async function createFolder(
  slug: string,
  projectId: string,
  name: string,
  parentId: string | null,
  userId: string,
  tags?: string[],
  documentType?: string | null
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
    .values({
      projectId,
      name: name.trim(),
      parentId,
      s3Key,
      tags: tags ?? [],
      documentType: documentType ?? null,
      createdById: userId,
    })
    .returning();

  return folder;
}

export async function deleteFolder(slug: string, projectId: string, folderId: string): Promise<void> {
  const { projectFolders, projectFiles, projectFileVersions } = getTenantTables(slug);

  // Collect this folder and all descendants
  const allFolders = await db
    .select({ id: projectFolders.id, parentId: projectFolders.parentId })
    .from(projectFolders)
    .where(eq(projectFolders.projectId, projectId));

  const folderIds = collectDescendantIds(allFolders, folderId);

  // Fetch all files in these folders
  const files = await db
    .select({ id: projectFiles.id })
    .from(projectFiles)
    .where(and(eq(projectFiles.projectId, projectId), inArray(projectFiles.folderId, folderIds)));

  // Delete all S3 objects for every version, then remove DB records
  for (const file of files) {
    await deleteFileVersionsAndRecord(slug, file.id);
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

/**
 * Returns files with their current version's metadata joined in.
 *
 * When folderId is omitted (the flat "All Files" view), the caller has only
 * been checked for project membership, not per-file/-folder access — so this
 * filters out files the user has no view permission on. When folderId is
 * given, the caller already verified canView on that specific folder, so no
 * further filtering is needed here.
 */
export async function getFiles(
  slug: string,
  projectId: string,
  folderId?: string,
  userId?: string,
  isAdmin?: boolean
) {
  const { projectFiles, projectFileVersions } = getTenantTables(slug);

  const condition = folderId
    ? and(eq(projectFiles.projectId, projectId), eq(projectFiles.folderId, folderId))
    : eq(projectFiles.projectId, projectId);

  const rows = await db
    .select({
      id: projectFiles.id,
      projectId: projectFiles.projectId,
      folderId: projectFiles.folderId,
      name: projectFiles.name,
      documentType: projectFiles.documentType,
      tags: projectFiles.tags,
      currentVersionId: projectFiles.currentVersionId,
      createdById: projectFiles.createdById,
      createdAt: projectFiles.createdAt,
      updatedAt: projectFiles.updatedAt,
      // Current version fields
      versionNumber: projectFileVersions.versionNumber,
      versionS3Key: projectFileVersions.s3Key,
      mimeType: projectFileVersions.mimeType,
      sizeBytes: projectFileVersions.sizeBytes,
      uploadStatus: projectFileVersions.uploadStatus,
      workflowStatus: projectFileVersions.workflowStatus,
      uploadedById: projectFileVersions.uploadedById,
      uploadedAt: projectFileVersions.uploadedAt,
    })
    .from(projectFiles)
    .leftJoin(projectFileVersions, eq(projectFileVersions.id, projectFiles.currentVersionId))
    .where(condition);

  if (folderId || isAdmin || !userId) return rows;

  const visible = await Promise.all(
    rows.map(async (row) => ({
      row,
      permission: await getUserFilePermission(slug, projectId, row.id, userId),
    }))
  );
  return visible.filter((v) => v.permission !== "NONE").map((v) => v.row);
}

/**
 * Checks if a file with this name already exists in the folder.
 * Returns the existing file record or null.
 */
export async function findExistingFile(
  slug: string,
  projectId: string,
  folderId: string | null,
  fileName: string
) {
  const { projectFiles } = getTenantTables(slug);

  const condition = folderId
    ? and(eq(projectFiles.projectId, projectId), eq(projectFiles.folderId, folderId), eq(projectFiles.name, fileName))
    : and(eq(projectFiles.projectId, projectId), sql`${projectFiles.folderId} IS NULL`, eq(projectFiles.name, fileName));

  const [existing] = await db.select().from(projectFiles).where(condition).limit(1);
  return existing ?? null;
}

/**
 * Creates a new file container + version 1, returning a presigned upload URL.
 * Call confirmUpload after the S3 PUT completes.
 */
export async function createUploadUrl(
  slug: string,
  projectId: string,
  folderId: string | null,
  fileName: string,
  mimeType: string,
  userId: string,
  tags?: string[],
  documentType?: string | null
) {
  assertAllowedExtension(fileName);

  const { projectFolders, projectFiles, projectFileVersions } = getTenantTables(slug);

  // Resolve folder S3 prefix (if any)
  let folderS3Prefix: string | null = null;
  let inheritedTags: string[] = [];
  let inheritedDocType: string | null = null;

  if (folderId) {
    const [folder] = await db
      .select({ s3Key: projectFolders.s3Key, tags: projectFolders.tags, documentType: projectFolders.documentType })
      .from(projectFolders)
      .where(and(eq(projectFolders.id, folderId), eq(projectFolders.projectId, projectId)))
      .limit(1);
    if (!folder) throw new AppError(404, "FOLDER_NOT_FOUND", "Folder not found.");
    folderS3Prefix = folder.s3Key;
    inheritedTags = (folder.tags as string[]) ?? [];
    inheritedDocType = folder.documentType ?? null;
  }

  const base = folderS3Prefix ?? rootPrefix(slug, projectId);
  const s3Key = fileVersionS3Key(base, fileName);

  // Create file container
  const [file] = await db
    .insert(projectFiles)
    .values({
      projectId,
      folderId,
      name: fileName,
      documentType: documentType ?? inheritedDocType,
      tags: tags ?? inheritedTags,
      createdById: userId,
    })
    .returning();

  // Create version 1
  const [version] = await db
    .insert(projectFileVersions)
    .values({
      fileId: file.id,
      versionNumber: 1,
      s3Key,
      mimeType,
      uploadStatus: "UPLOADING",
      workflowStatus: "DRAFT",
      uploadedById: userId,
      isLatest: true,
    })
    .returning();

  const command = new PutObjectCommand({
    Bucket: env.AWS_S3_BUCKET,
    Key: s3Key,
    ContentType: mimeType,
  });
  const uploadUrl = await getSignedUrl(s3Client, command, { expiresIn: 900 }); // 15 min

  return { fileId: file.id, versionId: version.id, s3Key, uploadUrl };
}

/**
 * Marks version 1 as AVAILABLE and sets projectFiles.currentVersionId.
 * Call this once the client confirms the S3 PUT completed.
 */
export async function confirmUpload(
  slug: string,
  projectId: string,
  fileId: string,
  versionId: string,
  sizeBytes: number
) {
  const { projectFiles, projectFileVersions } = getTenantTables(slug);

  const [version] = await db
    .select()
    .from(projectFileVersions)
    .where(and(eq(projectFileVersions.id, versionId), eq(projectFileVersions.fileId, fileId)))
    .limit(1);
  if (!version) throw new AppError(404, "VERSION_NOT_FOUND", "Version not found.");

  await assertWithinSizeLimit(sizeBytes, async () => {
    await s3Client.send(new DeleteObjectCommand({ Bucket: env.AWS_S3_BUCKET, Key: version.s3Key }));
    await db.delete(projectFileVersions).where(eq(projectFileVersions.id, versionId));
    await db.delete(projectFiles).where(eq(projectFiles.id, fileId));
  });

  const [updatedVersion] = await db
    .update(projectFileVersions)
    .set({ uploadStatus: "AVAILABLE", sizeBytes, uploadedAt: new Date() })
    .where(eq(projectFileVersions.id, versionId))
    .returning();

  const [updatedFile] = await db
    .update(projectFiles)
    .set({ currentVersionId: versionId, updatedAt: new Date() })
    .where(and(eq(projectFiles.id, fileId), eq(projectFiles.projectId, projectId)))
    .returning();

  if (!updatedFile) throw new AppError(404, "FILE_NOT_FOUND", "File not found.");

  return { file: updatedFile, version: updatedVersion };
}

/**
 * Creates a new upload URL for an additional version of an existing file.
 * Blocked when an approval is currently in progress (PENDING_* states).
 */
export async function requestNewVersionUpload(
  slug: string,
  projectId: string,
  fileId: string,
  mimeType: string,
  userId: string
) {
  const { projectFiles, projectFileVersions } = getTenantTables(slug);

  const [file] = await db
    .select()
    .from(projectFiles)
    .where(and(eq(projectFiles.id, fileId), eq(projectFiles.projectId, projectId)))
    .limit(1);
  if (!file) throw new AppError(404, "FILE_NOT_FOUND", "File not found.");

  assertAllowedExtension(file.name);

  // Block mid-approval uploads
  if (file.currentVersionId) {
    const [current] = await db
      .select({ workflowStatus: projectFileVersions.workflowStatus })
      .from(projectFileVersions)
      .where(eq(projectFileVersions.id, file.currentVersionId))
      .limit(1);

    const midApprovalStates = [
      "PENDING_PM", "PENDING_SA", "PENDING_FM",
      "AWAITING_PM_ACTION", "PENDING_CONSULTANT",
      "CONSULTANT_APPROVED", "PENDING_CLIENT",
    ];
    if (current && midApprovalStates.includes(current.workflowStatus)) {
      throw new AppError(409, "APPROVAL_IN_PROGRESS",
        "A new version cannot be uploaded while an approval is in progress. Cancel the current approval first.");
    }
  }

  // Remove any leftover UPLOADING version from a previous failed attempt
  await db
    .delete(projectFileVersions)
    .where(
      and(
        eq(projectFileVersions.fileId, fileId),
        eq(projectFileVersions.uploadStatus, "UPLOADING")
      )
    );

  // Determine next version number
  const [highest] = await db
    .select({ versionNumber: projectFileVersions.versionNumber })
    .from(projectFileVersions)
    .where(eq(projectFileVersions.fileId, fileId))
    .orderBy(desc(projectFileVersions.versionNumber))
    .limit(1);
  const nextVersion = (highest?.versionNumber ?? 0) + 1;

  // Get folder prefix for S3 key
  let base = rootPrefix(slug, projectId);
  if (file.folderId) {
    const { projectFolders } = getTenantTables(slug);
    const [folder] = await db
      .select({ s3Key: projectFolders.s3Key })
      .from(projectFolders)
      .where(eq(projectFolders.id, file.folderId))
      .limit(1);
    if (folder) base = folder.s3Key;
  }

  const s3Key = fileVersionS3Key(base, file.name);

  const [version] = await db
    .insert(projectFileVersions)
    .values({
      fileId,
      versionNumber: nextVersion,
      s3Key,
      mimeType,
      uploadStatus: "UPLOADING",
      workflowStatus: "DRAFT",
      uploadedById: userId,
      isLatest: false, // becomes true on confirmNewVersionUpload
    })
    .returning();

  const command = new PutObjectCommand({
    Bucket: env.AWS_S3_BUCKET,
    Key: s3Key,
    ContentType: mimeType,
  });
  const uploadUrl = await getSignedUrl(s3Client, command, { expiresIn: 900 });

  return { versionId: version.id, versionNumber: nextVersion, s3Key, uploadUrl };
}

/**
 * Confirms a new version upload: flips is_latest flags, updates currentVersionId, resets to DRAFT.
 */
export async function confirmNewVersionUpload(
  slug: string,
  projectId: string,
  fileId: string,
  versionId: string,
  sizeBytes: number
) {
  const { projectFiles, projectFileVersions } = getTenantTables(slug);

  const [newVersion] = await db
    .select()
    .from(projectFileVersions)
    .where(and(eq(projectFileVersions.id, versionId), eq(projectFileVersions.fileId, fileId)))
    .limit(1);
  if (!newVersion) throw new AppError(404, "VERSION_NOT_FOUND", "Version not found.");

  await assertWithinSizeLimit(sizeBytes, async () => {
    await s3Client.send(new DeleteObjectCommand({ Bucket: env.AWS_S3_BUCKET, Key: newVersion.s3Key }));
    await db.delete(projectFileVersions).where(eq(projectFileVersions.id, versionId));
  });

  // Mark all previous versions as not latest
  await db
    .update(projectFileVersions)
    .set({ isLatest: false })
    .where(and(eq(projectFileVersions.fileId, fileId), eq(projectFileVersions.isLatest, true)));

  // Confirm the new version
  const [updatedVersion] = await db
    .update(projectFileVersions)
    .set({ uploadStatus: "AVAILABLE", sizeBytes, uploadedAt: new Date(), isLatest: true, workflowStatus: "DRAFT" })
    .where(eq(projectFileVersions.id, versionId))
    .returning();

  // Point file to new version
  const [updatedFile] = await db
    .update(projectFiles)
    .set({ currentVersionId: versionId, updatedAt: new Date() })
    .where(and(eq(projectFiles.id, fileId), eq(projectFiles.projectId, projectId)))
    .returning();

  if (!updatedFile) throw new AppError(404, "FILE_NOT_FOUND", "File not found.");

  return { file: updatedFile, version: updatedVersion };
}

/**
 * Restores a previous version by copying its S3 object to a new key,
 * creating a new version entry (is_latest=true), and pointing currentVersionId to it.
 * Approval history is preserved; the restored version starts as DRAFT.
 */
export async function restoreVersion(
  slug: string,
  projectId: string,
  fileId: string,
  targetVersionId: string,
  userId: string
) {
  const { projectFiles, projectFileVersions } = getTenantTables(slug);

  const [file] = await db
    .select()
    .from(projectFiles)
    .where(and(eq(projectFiles.id, fileId), eq(projectFiles.projectId, projectId)))
    .limit(1);
  if (!file) throw new AppError(404, "FILE_NOT_FOUND", "File not found.");

  const [targetVersion] = await db
    .select()
    .from(projectFileVersions)
    .where(and(eq(projectFileVersions.id, targetVersionId), eq(projectFileVersions.fileId, fileId)))
    .limit(1);
  if (!targetVersion) throw new AppError(404, "VERSION_NOT_FOUND", "Target version not found.");

  // Determine next version number
  const [highest] = await db
    .select({ versionNumber: projectFileVersions.versionNumber })
    .from(projectFileVersions)
    .where(eq(projectFileVersions.fileId, fileId))
    .orderBy(desc(projectFileVersions.versionNumber))
    .limit(1);
  const nextVersion = (highest?.versionNumber ?? 0) + 1;

  // Determine folder prefix for new S3 key
  let base = rootPrefix(slug, projectId);
  if (file.folderId) {
    const { projectFolders } = getTenantTables(slug);
    const [folder] = await db
      .select({ s3Key: projectFolders.s3Key })
      .from(projectFolders)
      .where(eq(projectFolders.id, file.folderId))
      .limit(1);
    if (folder) base = folder.s3Key;
  }

  const newS3Key = fileVersionS3Key(base, file.name);

  // Copy S3 object
  await s3Client.send(new CopyObjectCommand({
    Bucket: env.AWS_S3_BUCKET,
    CopySource: `${env.AWS_S3_BUCKET}/${targetVersion.s3Key}`,
    Key: newS3Key,
  }));

  // Mark all existing versions as not latest
  await db
    .update(projectFileVersions)
    .set({ isLatest: false })
    .where(and(eq(projectFileVersions.fileId, fileId), eq(projectFileVersions.isLatest, true)));

  // Insert restored version
  const [restoredVersion] = await db
    .insert(projectFileVersions)
    .values({
      fileId,
      versionNumber: nextVersion,
      s3Key: newS3Key,
      mimeType: targetVersion.mimeType,
      sizeBytes: targetVersion.sizeBytes,
      uploadStatus: "AVAILABLE",
      workflowStatus: "DRAFT",
      uploadedById: userId,
      uploadedAt: new Date(),
      isLatest: true,
    })
    .returning();

  const [updatedFile] = await db
    .update(projectFiles)
    .set({ currentVersionId: restoredVersion.id, updatedAt: new Date() })
    .where(eq(projectFiles.id, fileId))
    .returning();

  return { file: updatedFile, version: restoredVersion, restoredFromVersion: targetVersion.versionNumber };
}

/**
 * Returns the full file detail: metadata, all versions (newest first), and approval history.
 */
export async function getFileDetail(slug: string, projectId: string, fileId: string) {
  const { projectFiles, projectFileVersions, fileApprovalRequests, fileApprovalSteps } = getTenantTables(slug);

  const [file] = await db
    .select()
    .from(projectFiles)
    .where(and(eq(projectFiles.id, fileId), eq(projectFiles.projectId, projectId)))
    .limit(1);
  if (!file) throw new AppError(404, "FILE_NOT_FOUND", "File not found.");

  const versions = await db
    .select()
    .from(projectFileVersions)
    .where(eq(projectFileVersions.fileId, fileId))
    .orderBy(desc(projectFileVersions.versionNumber));

  const requests = await db
    .select()
    .from(fileApprovalRequests)
    .where(eq(fileApprovalRequests.fileId, fileId))
    .orderBy(desc(fileApprovalRequests.createdAt));

  const stepsByRequest: Record<string, typeof fileApprovalSteps.$inferSelect[]> = {};
  for (const req of requests) {
    stepsByRequest[req.id] = await db
      .select()
      .from(fileApprovalSteps)
      .where(eq(fileApprovalSteps.requestId, req.id))
      .orderBy(fileApprovalSteps.stepOrder);
  }

  return { file, versions, requests, stepsByRequest };
}

/**
 * Signs a presigned URL that opens a given S3 object inline in the browser
 * (PDF renders, images display, etc.) rather than forcing a download.
 * Shared by the authenticated view-URL endpoint and the public magic-link
 * review flow, which both need to render the same file inline.
 */
async function signInlineViewUrl(s3Key: string, mimeType: string | null, fileName: string) {
  const command = new GetObjectCommand({
    Bucket: env.AWS_S3_BUCKET,
    Key: s3Key,
    ResponseContentDisposition: `inline; filename="${fileName}"`,
    // Tell the browser the correct type so it renders (not downloads) the file
    ...(mimeType && { ResponseContentType: mimeType }),
  });
  const viewUrl = await getSignedUrl(s3Client, command, { expiresIn: 3600 });
  return { viewUrl, expiresIn: 3600 };
}

/**
 * Generates a presigned URL that opens the file inline in the browser
 * (PDF renders, images display, etc.) rather than forcing a download.
 */
export async function createViewUrl(slug: string, projectId: string, fileId: string) {
  const { projectFiles, projectFileVersions } = getTenantTables(slug);

  const [file] = await db
    .select()
    .from(projectFiles)
    .where(and(eq(projectFiles.id, fileId), eq(projectFiles.projectId, projectId)))
    .limit(1);
  if (!file) throw new AppError(404, "FILE_NOT_FOUND", "File not found.");
  if (!file.currentVersionId) throw new AppError(409, "NO_VERSION", "File has no confirmed version yet.");

  const [version] = await db
    .select()
    .from(projectFileVersions)
    .where(eq(projectFileVersions.id, file.currentVersionId))
    .limit(1);
  if (!version || version.uploadStatus !== "AVAILABLE") {
    throw new AppError(409, "FILE_NOT_READY", "File is not yet available for viewing.");
  }

  return signInlineViewUrl(version.s3Key, version.mimeType, file.name);
}

/**
 * Generates a presigned inline-view URL for a specific, already-resolved file
 * version — used by the public magic-link review flow, which has no project
 * or user context to re-derive the file/version through createViewUrl.
 * Returns null instead of throwing when the version isn't ready to view, so
 * the review page can render without a preview rather than failing to load.
 */
export async function createViewUrlForVersion(
  version: { s3Key: string; mimeType: string | null; uploadStatus: string } | null,
  fileName: string
) {
  if (!version || version.uploadStatus !== "AVAILABLE") return null;
  return signInlineViewUrl(version.s3Key, version.mimeType, fileName);
}

/**
 * Generates a presigned download URL for the current version of a file.
 */
export async function createDownloadUrl(slug: string, projectId: string, fileId: string) {
  const { projectFiles, projectFileVersions } = getTenantTables(slug);

  const [file] = await db
    .select()
    .from(projectFiles)
    .where(and(eq(projectFiles.id, fileId), eq(projectFiles.projectId, projectId)))
    .limit(1);
  if (!file) throw new AppError(404, "FILE_NOT_FOUND", "File not found.");
  if (!file.currentVersionId) throw new AppError(409, "NO_VERSION", "File has no confirmed version yet.");

  const [version] = await db
    .select()
    .from(projectFileVersions)
    .where(eq(projectFileVersions.id, file.currentVersionId))
    .limit(1);
  if (!version || version.uploadStatus !== "AVAILABLE") {
    throw new AppError(409, "FILE_NOT_READY", "File is not yet available for download.");
  }

  const command = new GetObjectCommand({
    Bucket: env.AWS_S3_BUCKET,
    Key: version.s3Key,
    ResponseContentDisposition: `attachment; filename="${file.name}"`,
  });
  const downloadUrl = await getSignedUrl(s3Client, command, { expiresIn: 3600 });

  return { downloadUrl, expiresIn: 3600 };
}

/**
 * Permanently deletes a file and all its versions from S3 and the DB.
 */
export async function deleteFile(slug: string, projectId: string, fileId: string): Promise<void> {
  const { projectFiles } = getTenantTables(slug);

  const [file] = await db
    .select({ id: projectFiles.id })
    .from(projectFiles)
    .where(and(eq(projectFiles.id, fileId), eq(projectFiles.projectId, projectId)))
    .limit(1);
  if (!file) throw new AppError(404, "FILE_NOT_FOUND", "File not found.");

  await deleteFileVersionsAndRecord(slug, fileId);
}

// ── Internal: delete all S3 objects for a file's versions, then the DB record ──

async function deleteFileVersionsAndRecord(slug: string, fileId: string): Promise<void> {
  const { projectFiles, projectFileVersions } = getTenantTables(slug);

  const versions = await db
    .select({ s3Key: projectFileVersions.s3Key })
    .from(projectFileVersions)
    .where(eq(projectFileVersions.fileId, fileId));

  for (const v of versions) {
    try {
      await s3Client.send(new DeleteObjectCommand({ Bucket: env.AWS_S3_BUCKET, Key: v.s3Key }));
    } catch {
      // Ignore S3 errors during bulk delete — record cleanup continues
    }
  }

  // Cascade deletes versions + approval records via DB FK ON DELETE CASCADE
  await db.delete(projectFiles).where(eq(projectFiles.id, fileId));
}
