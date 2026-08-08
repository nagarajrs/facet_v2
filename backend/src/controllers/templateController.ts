/**
 * src/controllers/templateController.ts
 *
 * Platform admin handlers for template CRUD and folder tree management.
 * All routes require Xovo admin auth (applied at the route level).
 */

import { Response } from "express";
import { validationResult } from "express-validator";
import { AuthenticatedRequest } from "../types";
import * as templateService from "../services/templateService";
import { asyncHandler } from "../middleware/asyncHandler";

function validate(req: AuthenticatedRequest, res: Response): boolean {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    res.status(400).json({ success: false, errors: errors.array() });
    return false;
  }
  return true;
}

// ── Template CRUD ─────────────────────────────────────────────────────────────

async function _listTemplates(req: AuthenticatedRequest, res: Response): Promise<void> {
  const templates = await templateService.listAllTemplates();
  res.json({ success: true, data: templates });
}

async function _listTemplatesForTenant(req: AuthenticatedRequest, res: Response): Promise<void> {
  const tenantId = req.tenantUser!.tenantId;
  const templates = await templateService.listTemplatesForTenant(tenantId);
  res.json({ success: true, data: templates });
}

async function _getTemplate(req: AuthenticatedRequest, res: Response): Promise<void> {
  const template = await templateService.getTemplateWithTree(req.params.id);
  res.json({ success: true, data: template });
}

async function _createTemplate(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!validate(req, res)) return;
  const { name, description, tenantId } = req.body as { name: string; description?: string; tenantId?: string };

  const template = tenantId
    ? await templateService.createTenantTemplate(name, description, tenantId)
    : await templateService.createPlatformTemplate(name, description, req.admin!.adminId);

  res.status(201).json({ success: true, data: template });
}

async function _updateTemplate(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!validate(req, res)) return;
  const { name, description } = req.body as { name?: string; description?: string | null };
  const template = await templateService.updateTemplate(req.params.id, name, description);
  res.json({ success: true, data: template });
}

async function _deleteTemplate(req: AuthenticatedRequest, res: Response): Promise<void> {
  await templateService.deleteTemplate(req.params.id);
  res.json({ success: true, message: "Template deleted." });
}

// ── Folder management ─────────────────────────────────────────────────────────

async function _addFolder(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!validate(req, res)) return;
  const { name, parentId, sortOrder } = req.body as { name: string; parentId?: string | null; sortOrder?: number };
  const template = await templateService.addFolder(
    req.params.id,
    name,
    parentId ?? null,
    sortOrder ?? 0
  );
  res.status(201).json({ success: true, data: template });
}

async function _renameFolder(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!validate(req, res)) return;
  const { name } = req.body as { name: string };
  const template = await templateService.renameFolder(req.params.id, req.params.folderId, name);
  res.json({ success: true, data: template });
}

async function _deleteFolder(req: AuthenticatedRequest, res: Response): Promise<void> {
  const template = await templateService.deleteFolder(req.params.id, req.params.folderId);
  res.json({ success: true, data: template });
}

export const listTemplates = asyncHandler(_listTemplates);
export const listTemplatesForTenant = asyncHandler(_listTemplatesForTenant);
export const getTemplate = asyncHandler(_getTemplate);
export const createTemplate = asyncHandler(_createTemplate);
export const updateTemplate = asyncHandler(_updateTemplate);
export const deleteTemplate = asyncHandler(_deleteTemplate);
export const addFolder = asyncHandler(_addFolder);
export const renameFolder = asyncHandler(_renameFolder);
export const deleteFolder = asyncHandler(_deleteFolder);
