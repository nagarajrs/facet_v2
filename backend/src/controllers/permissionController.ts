/**
 * src/controllers/permissionController.ts
 *
 * Handlers for role-based folder and file permission management.
 * All routes require tenantAuth; mutations require admin or PM.
 */

import { Response } from "express";
import { validationResult } from "express-validator";
import { AuthenticatedRequest } from "../types";
import * as permService from "../services/permissionService";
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
    tenantId: req.tenantUser!.tenantId,
  };
}

// ── Folder permissions ────────────────────────────────────────────────────────

/**
 * GET /projects/:projectId/documents/folders/:folderId/permissions
 * Returns the full permission matrix (all roles + raw + resolved) for a folder.
 */
async function _getFolderMatrix(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { slug, tenantId } = tenantCtx(req);
  const matrix = await permService.getFolderPermissionMatrix(
    slug,
    tenantId,
    req.params.projectId,
    req.params.folderId
  );
  res.json({ success: true, data: matrix });
}

/**
 * POST /projects/:projectId/documents/folders/:folderId/permissions
 * Sets or updates the permission for a specific role on this folder.
 */
async function _setFolderPermission(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!validate(req, res)) return;
  const { slug, userId } = tenantCtx(req);
  const { roleId, permission } = req.body as { roleId: string; permission: string };

  await permService.setFolderRolePermission(
    slug,
    req.params.projectId,
    req.params.folderId,
    roleId,
    permission as any,
    userId
  );
  res.json({ success: true, message: "Folder permission updated." });
}

/**
 * POST /projects/:projectId/documents/folders/:folderId/push-down
 * Pushes a permission for a role down to all descendant folders.
 */
async function _pushDownPermission(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!validate(req, res)) return;
  const { slug, userId } = tenantCtx(req);
  const { roleId, permission, excludeFolderIds = [] } = req.body as {
    roleId: string;
    permission: string;
    excludeFolderIds?: string[];
  };

  await permService.pushDownFolderPermission(
    slug,
    req.params.projectId,
    req.params.folderId,
    roleId,
    permission as any,
    userId,
    excludeFolderIds
  );
  res.json({ success: true, message: "Permission pushed down to child folders." });
}

/**
 * PATCH /projects/:projectId/documents/folders/:folderId/inheritance
 * Toggles the stopInheritance flag on a folder.
 */
async function _toggleInheritance(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!validate(req, res)) return;
  const { slug, userId } = tenantCtx(req);
  const { stopInheritance } = req.body as { stopInheritance: boolean };

  await permService.toggleFolderInheritance(
    slug,
    req.params.projectId,
    req.params.folderId,
    stopInheritance,
    userId
  );
  res.json({ success: true, message: `Inheritance ${stopInheritance ? "stopped" : "resumed"}.` });
}

// ── File permissions ──────────────────────────────────────────────────────────

/**
 * GET /projects/:projectId/documents/files/:fileId/permissions
 * Returns all role-permission rows for a file (for the permission editor).
 */
async function _getFilePermissions(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { slug } = tenantCtx(req);
  const rows = await permService.getFileRolePermissions(slug, req.params.fileId);
  res.json({ success: true, data: rows });
}

/**
 * POST /projects/:projectId/documents/files/:fileId/permissions
 * Sets or updates the permission for a specific role on this file.
 */
async function _setFilePermission(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!validate(req, res)) return;
  const { slug, userId } = tenantCtx(req);
  const { roleId, permission } = req.body as { roleId: string; permission: string };

  await permService.setFileRolePermission(
    slug,
    req.params.projectId,
    req.params.fileId,
    roleId,
    permission as any,
    userId
  );
  res.json({ success: true, message: "File permission updated." });
}

export const getFolderMatrix = asyncHandler(_getFolderMatrix);
export const setFolderPermission = asyncHandler(_setFolderPermission);
export const pushDownPermission = asyncHandler(_pushDownPermission);
export const toggleInheritance = asyncHandler(_toggleInheritance);
export const getFilePermissions = asyncHandler(_getFilePermissions);
export const setFilePermission = asyncHandler(_setFilePermission);
