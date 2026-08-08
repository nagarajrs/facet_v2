/**
 * src/controllers/clientController.ts
 *
 * Handles client invitation management for projects.
 * Invite/revoke restricted to admin or PM; list open to any project member.
 */

import { Response } from "express";
import { validationResult } from "express-validator";
import { AuthenticatedRequest } from "../types";
import * as clientService from "../services/clientInviteService";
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
    tenantId: req.tenantUser!.tenantId,
    userId: req.tenantUser!.userId,
  };
}

/**
 * GET /projects/:projectId/clients
 * Lists all client invitations for a project.
 */
async function _listClients(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { slug } = tenantCtx(req);
  const invitations = await clientService.listInvitations(slug, req.params.projectId);
  res.json({ success: true, data: invitations });
}

/**
 * POST /projects/:projectId/clients/invite
 * Invites an external client to the project.
 */
async function _inviteClient(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!validate(req, res)) return;
  const { slug, tenantId, userId } = tenantCtx(req);
  const { email, name, expiresInHours } = req.body as {
    email: string;
    name: string;
    expiresInHours?: number;
  };

  const invitation = await clientService.inviteClient(
    slug,
    tenantId,
    req.params.projectId,
    email,
    name,
    userId,
    expiresInHours
  );
  res.status(201).json({ success: true, data: invitation });
}

/**
 * DELETE /projects/:projectId/clients/:invitationId
 * Revokes a client invitation and deactivates the account if no other memberships exist.
 */
async function _revokeClient(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { slug } = tenantCtx(req);
  await clientService.revokeInvitation(slug, req.params.projectId, req.params.invitationId);
  res.json({ success: true, message: "Client invitation revoked." });
}

export const listClients = asyncHandler(_listClients);
export const inviteClient = asyncHandler(_inviteClient);
export const revokeClient = asyncHandler(_revokeClient);
