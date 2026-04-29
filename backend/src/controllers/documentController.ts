/**
 * src/controllers/documentController.ts
 *
 * Handles folder and file operations for a project's document store.
 * Permission checks delegate to documentService.assertDocPermission.
 */

import { Response } from "express";
import { validationResult } from "express-validator";
import { AuthenticatedRequest } from "../types";
import * as documentService from "../services/documentService";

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

export async function applyTemplate(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { slug, userId } = tenantCtx(req);
  const { templateId } = req.body as { templateId: string };
  await documentService.applyTemplate(slug, req.params.projectId, templateId, userId);
  res.json({ success: true, message: "Template applied." });
}

// ── Folder endpoints ──────────────────────────────────────────────────────────

export async function getFolderTree(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { slug, userId, isAdmin } = tenantCtx(req);
  await documentService.assertDocPermission(slug, req.params.projectId, userId, isAdmin, "canView");
  const folders = await documentService.getFolderTree(slug, req.params.projectId);
  res.json({ success: true, data: folders });
}

export async function createFolder(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!validate(req, res)) return;
  const { slug, userId, isAdmin } = tenantCtx(req);
  await documentService.assertDocPermission(slug, req.params.projectId, userId, isAdmin, "canUpload");
  const { name, parentId } = req.body as { name: string; parentId?: string | null };
  const folder = await documentService.createFolder(slug, req.params.projectId, name, parentId ?? null, userId);
  res.status(201).json({ success: true, data: folder });
}

export async function deleteFolder(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { slug, userId, isAdmin } = tenantCtx(req);
  await documentService.assertDocPermission(slug, req.params.projectId, userId, isAdmin, "canUpload");
  await documentService.deleteFolder(slug, req.params.projectId, req.params.folderId);
  res.json({ success: true, message: "Folder deleted." });
}

// ── File endpoints ────────────────────────────────────────────────────────────

export async function getFiles(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { slug, userId, isAdmin } = tenantCtx(req);
  await documentService.assertDocPermission(slug, req.params.projectId, userId, isAdmin, "canView");
  const folderId = req.query.folderId as string | undefined;
  const files = await documentService.getFiles(slug, req.params.projectId, folderId);
  res.json({ success: true, data: files });
}

export async function requestUpload(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!validate(req, res)) return;
  const { slug, userId, isAdmin } = tenantCtx(req);
  await documentService.assertDocPermission(slug, req.params.projectId, userId, isAdmin, "canUpload");
  const { folderId, fileName, mimeType } = req.body as { folderId?: string; fileName: string; mimeType: string };
  const result = await documentService.createUploadUrl(
    slug,
    req.params.projectId,
    folderId ?? null,
    fileName,
    mimeType,
    userId
  );
  res.status(201).json({ success: true, data: result });
}

export async function confirmUpload(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!validate(req, res)) return;
  const { slug } = tenantCtx(req);
  const { sizeBytes } = req.body as { sizeBytes: number };
  const file = await documentService.confirmUpload(slug, req.params.projectId, req.params.fileId, sizeBytes);
  res.json({ success: true, data: file });
}

export async function getDownloadUrl(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { slug, userId, isAdmin } = tenantCtx(req);
  await documentService.assertDocPermission(slug, req.params.projectId, userId, isAdmin, "canDownload");
  const result = await documentService.createDownloadUrl(slug, req.params.projectId, req.params.fileId);
  res.json({ success: true, data: result });
}

export async function deleteFile(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { slug, userId, isAdmin } = tenantCtx(req);
  await documentService.assertDocPermission(slug, req.params.projectId, userId, isAdmin, "canUpload");
  await documentService.deleteFile(slug, req.params.projectId, req.params.fileId);
  res.json({ success: true, message: "File deleted." });
}
