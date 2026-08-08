/**
 * src/controllers/documentController.ts
 *
 * Handles folder and versioned file operations for a project's document store.
 * Permission checks delegate to documentService.assertDocPermission.
 */

import { Response } from "express";
import { validationResult } from "express-validator";
import { AuthenticatedRequest } from "../types";
import * as documentService from "../services/documentService";
import { asyncHandler } from "../middleware/asyncHandler";

function validate(req: AuthenticatedRequest, res: Response): boolean {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    res.status(400).json({ success: false, errors: errors.array() });
    return false;
  }
  return true;
}

function tenantCtx(req: AuthenticatedRequest) {
  return {
    slug: req.tenantUser!.tenantSlug,
    userId: req.tenantUser!.userId,
    isAdmin: req.tenantUser!.isAdmin,
  };
}

// ── Template application ──────────────────────────────────────────────────────

async function _applyTemplate(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { slug, userId } = tenantCtx(req);
  const { templateId } = req.body as { templateId: string };
  await documentService.applyTemplate(slug, req.params.projectId, templateId, userId);
  res.json({ success: true, message: "Template applied." });
}

// ── Folder endpoints ──────────────────────────────────────────────────────────

async function _getFolderTree(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { slug, userId, isAdmin } = tenantCtx(req);
  // Any project member can see the folder tree; per-folder visibility is filtered in the service.
  await documentService.assertDocPermission(slug, req.params.projectId, userId, isAdmin, "canView");
  const folders = await documentService.getFolderTree(slug, req.params.projectId, userId, isAdmin);
  res.json({ success: true, data: folders });
}

async function _createFolder(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!validate(req, res)) return;
  const { slug, userId, isAdmin } = tenantCtx(req);
  const { name, parentId, tags, documentType } = req.body as {
    name: string;
    parentId?: string | null;
    tags?: string[];
    documentType?: "DESIGN" | "FINANCE" | null;
  };
  // FULL on the parent folder is required to create a child (or project membership for root folders).
  await documentService.assertDocPermission(
    slug, req.params.projectId, userId, isAdmin, "canUpload",
    parentId ?? null, "FOLDER"
  );
  const folder = await documentService.createFolder(
    slug, req.params.projectId, name, parentId ?? null, userId, tags, documentType
  );
  res.status(201).json({ success: true, data: folder });
}

async function _deleteFolder(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { slug, userId, isAdmin } = tenantCtx(req);
  await documentService.assertDocPermission(
    slug, req.params.projectId, userId, isAdmin, "canUpload",
    req.params.folderId, "FOLDER"
  );
  await documentService.deleteFolder(slug, req.params.projectId, req.params.folderId);
  res.json({ success: true, message: "Folder deleted." });
}

// ── File listing ──────────────────────────────────────────────────────────────

async function _getFiles(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { slug, userId, isAdmin } = tenantCtx(req);
  const folderId = req.query.folderId as string | undefined;
  // Check at folder level when folderId is provided, otherwise project membership.
  await documentService.assertDocPermission(
    slug, req.params.projectId, userId, isAdmin, "canView",
    folderId ?? null, "FOLDER"
  );
  const files = await documentService.getFiles(slug, req.params.projectId, folderId, userId, isAdmin);
  res.json({ success: true, data: files });
}

async function _getFileDetail(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { slug, userId, isAdmin } = tenantCtx(req);
  await documentService.assertDocPermission(
    slug, req.params.projectId, userId, isAdmin, "canView",
    req.params.fileId, "FILE"
  );
  const detail = await documentService.getFileDetail(slug, req.params.projectId, req.params.fileId);
  res.json({ success: true, data: detail });
}

/**
 * Checks whether a filename already exists in a folder.
 * Returns { exists: true, fileId } if found, or { exists: false } if not.
 */
async function _checkExistingFile(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { slug, userId, isAdmin } = tenantCtx(req);
  const { fileName, folderId } = req.query as { fileName: string; folderId?: string };
  await documentService.assertDocPermission(
    slug, req.params.projectId, userId, isAdmin, "canView",
    folderId ?? null, "FOLDER"
  );
  const existing = await documentService.findExistingFile(
    slug, req.params.projectId, folderId ?? null, fileName
  );
  if (existing) {
    res.json({ success: true, data: { exists: true, fileId: existing.id, fileName: existing.name } });
  } else {
    res.json({ success: true, data: { exists: false } });
  }
}

// ── Upload (new file, version 1) ──────────────────────────────────────────────

async function _requestUpload(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!validate(req, res)) return;
  const { slug, userId, isAdmin } = tenantCtx(req);
  const { folderId, fileName, mimeType, tags, documentType } = req.body as {
    folderId?: string | null;
    fileName: string;
    mimeType: string;
    tags?: string[];
    documentType?: "DESIGN" | "FINANCE" | null;
  };
  await documentService.assertDocPermission(
    slug, req.params.projectId, userId, isAdmin, "canUpload",
    folderId ?? null, "FOLDER"
  );
  const result = await documentService.createUploadUrl(
    slug, req.params.projectId, folderId ?? null, fileName, mimeType, userId, tags, documentType
  );
  res.status(201).json({ success: true, data: result });
}

async function _confirmUpload(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!validate(req, res)) return;
  const { slug, userId, isAdmin } = tenantCtx(req);
  await documentService.assertDocPermission(
    slug, req.params.projectId, userId, isAdmin, "canUpload",
    req.params.fileId, "FILE"
  );
  const { versionId, sizeBytes } = req.body as { versionId: string; sizeBytes: number };
  const result = await documentService.confirmUpload(
    slug, req.params.projectId, req.params.fileId, versionId, sizeBytes
  );
  res.json({ success: true, data: result });
}

// ── New version upload ────────────────────────────────────────────────────────

async function _requestNewVersionUpload(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!validate(req, res)) return;
  const { slug, userId, isAdmin } = tenantCtx(req);
  await documentService.assertDocPermission(
    slug, req.params.projectId, userId, isAdmin, "canUpload",
    req.params.fileId, "FILE"
  );
  const { mimeType } = req.body as { mimeType: string };
  const result = await documentService.requestNewVersionUpload(
    slug, req.params.projectId, req.params.fileId, mimeType, userId
  );
  res.status(201).json({ success: true, data: result });
}

async function _confirmNewVersionUpload(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!validate(req, res)) return;
  const { slug, userId, isAdmin } = tenantCtx(req);
  await documentService.assertDocPermission(
    slug, req.params.projectId, userId, isAdmin, "canUpload",
    req.params.fileId, "FILE"
  );
  const { versionId, sizeBytes } = req.body as { versionId: string; sizeBytes: number };
  const result = await documentService.confirmNewVersionUpload(
    slug, req.params.projectId, req.params.fileId, versionId, sizeBytes
  );
  res.json({ success: true, data: result });
}

// ── Version restore ───────────────────────────────────────────────────────────

async function _restoreVersion(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!validate(req, res)) return;
  const { slug, userId, isAdmin } = tenantCtx(req);
  await documentService.assertDocPermission(
    slug, req.params.projectId, userId, isAdmin, "canUpload",
    req.params.fileId, "FILE"
  );
  const { versionId } = req.body as { versionId: string };
  const result = await documentService.restoreVersion(
    slug, req.params.projectId, req.params.fileId, versionId, userId
  );
  res.json({ success: true, data: result });
}

// ── View, download & delete ───────────────────────────────────────────────────

async function _getViewUrl(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { slug, userId, isAdmin } = tenantCtx(req);
  await documentService.assertDocPermission(
    slug, req.params.projectId, userId, isAdmin, "canView",
    req.params.fileId, "FILE"
  );
  const result = await documentService.createViewUrl(slug, req.params.projectId, req.params.fileId);
  res.json({ success: true, data: result });
}

async function _getDownloadUrl(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { slug, userId, isAdmin } = tenantCtx(req);
  await documentService.assertDocPermission(
    slug, req.params.projectId, userId, isAdmin, "canDownload",
    req.params.fileId, "FILE"
  );
  const result = await documentService.createDownloadUrl(slug, req.params.projectId, req.params.fileId);
  res.json({ success: true, data: result });
}

async function _deleteFile(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { slug, userId, isAdmin } = tenantCtx(req);
  await documentService.assertDocPermission(
    slug, req.params.projectId, userId, isAdmin, "canUpload",
    req.params.fileId, "FILE"
  );
  await documentService.deleteFile(slug, req.params.projectId, req.params.fileId);
  res.json({ success: true, message: "File deleted." });
}

export const applyTemplate = asyncHandler(_applyTemplate);
export const getFolderTree = asyncHandler(_getFolderTree);
export const createFolder = asyncHandler(_createFolder);
export const deleteFolder = asyncHandler(_deleteFolder);
export const getFiles = asyncHandler(_getFiles);
export const getFileDetail = asyncHandler(_getFileDetail);
export const checkExistingFile = asyncHandler(_checkExistingFile);
export const requestUpload = asyncHandler(_requestUpload);
export const confirmUpload = asyncHandler(_confirmUpload);
export const requestNewVersionUpload = asyncHandler(_requestNewVersionUpload);
export const confirmNewVersionUpload = asyncHandler(_confirmNewVersionUpload);
export const restoreVersion = asyncHandler(_restoreVersion);
export const getViewUrl = asyncHandler(_getViewUrl);
export const getDownloadUrl = asyncHandler(_getDownloadUrl);
export const deleteFile = asyncHandler(_deleteFile);
