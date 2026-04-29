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

function validate(req: AuthenticatedRequest, res: Response): boolean {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    res.status(400).json({ success: false, errors: errors.array() });
    return false;
  }
  return true;
}

// ── Template CRUD ─────────────────────────────────────────────────────────────

export async function listTemplates(req: AuthenticatedRequest, res: Response): Promise<void> {
  const templates = await templateService.listAllTemplates();
  res.json({ success: true, data: templates });
}

export async function listTemplatesForTenant(req: AuthenticatedRequest, res: Response): Promise<void> {
  const tenantId = req.tenantUser!.tenantId;
  const templates = await templateService.listTemplatesForTenant(tenantId);
  res.json({ success: true, data: templates });
}

export async function getTemplate(req: AuthenticatedRequest, res: Response): Promise<void> {
  const template = await templateService.getTemplateWithTree(req.params.id);
  res.json({ success: true, data: template });
}

export async function createTemplate(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!validate(req, res)) return;
  const { name, description, tenantId } = req.body as { name: string; description?: string; tenantId?: string };

  const template = tenantId
    ? await templateService.createTenantTemplate(name, description, tenantId)
    : await templateService.createPlatformTemplate(name, description, req.admin!.adminId);

  res.status(201).json({ success: true, data: template });
}

export async function updateTemplate(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!validate(req, res)) return;
  const { name, description } = req.body as { name?: string; description?: string | null };
  const template = await templateService.updateTemplate(req.params.id, name, description);
  res.json({ success: true, data: template });
}

export async function deleteTemplate(req: AuthenticatedRequest, res: Response): Promise<void> {
  await templateService.deleteTemplate(req.params.id);
  res.json({ success: true, message: "Template deleted." });
}

// ── Folder management ─────────────────────────────────────────────────────────

export async function addFolder(req: AuthenticatedRequest, res: Response): Promise<void> {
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

export async function renameFolder(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!validate(req, res)) return;
  const { name } = req.body as { name: string };
  const template = await templateService.renameFolder(req.params.id, req.params.folderId, name);
  res.json({ success: true, data: template });
}

export async function deleteFolder(req: AuthenticatedRequest, res: Response): Promise<void> {
  const template = await templateService.deleteFolder(req.params.id, req.params.folderId);
  res.json({ success: true, data: template });
}
