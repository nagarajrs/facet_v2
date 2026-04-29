/**
 * src/controllers/projectMemberController.ts
 *
 * Manages per-user document permission memberships for a project.
 * All routes require tenantAuth; mutations require admin or PM.
 */

import { Response } from "express";
import { validationResult } from "express-validator";
import { AuthenticatedRequest } from "../types";
import * as memberService from "../services/projectMemberService";

function validate(req: AuthenticatedRequest, res: Response): boolean {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    res.status(400).json({ success: false, errors: errors.array() });
    return false;
  }
  return true;
}

export async function listMembers(req: AuthenticatedRequest, res: Response): Promise<void> {
  const slug = req.tenantUser!.tenantSlug;
  const members = await memberService.listMembers(slug, req.params.projectId);
  res.json({ success: true, data: members });
}

export async function addMember(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!validate(req, res)) return;
  const slug = req.tenantUser!.tenantSlug;
  const addedById = req.tenantUser!.userId;
  const { userId, canView = true, canUpload = false, canDownload = false } =
    req.body as { userId: string; canView?: boolean; canUpload?: boolean; canDownload?: boolean };

  const member = await memberService.addMember(
    slug,
    req.params.projectId,
    userId,
    canView,
    canUpload,
    canDownload,
    addedById
  );
  res.status(201).json({ success: true, data: member });
}

export async function updateMember(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!validate(req, res)) return;
  const slug = req.tenantUser!.tenantSlug;
  const { canView = true, canUpload = false, canDownload = false } =
    req.body as { canView?: boolean; canUpload?: boolean; canDownload?: boolean };

  const member = await memberService.updateMember(
    slug,
    req.params.projectId,
    req.params.memberId,
    canView,
    canUpload,
    canDownload
  );
  res.json({ success: true, data: member });
}

export async function removeMember(req: AuthenticatedRequest, res: Response): Promise<void> {
  const slug = req.tenantUser!.tenantSlug;
  await memberService.removeMember(slug, req.params.projectId, req.params.memberId);
  res.json({ success: true, message: "Member removed." });
}
