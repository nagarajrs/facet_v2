/**
 * src/controllers/projectMemberController.ts
 *
 * Project member management under the v3 role-based permission model.
 * Each user may hold multiple roles on a project (one project_members row per role).
 * Client role assignments are managed via clientController instead.
 */

import { Response } from "express";
import { validationResult } from "express-validator";
import { AuthenticatedRequest } from "../types";
import * as memberService from "../services/projectMemberService";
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

/**
 * GET /projects/:projectId/members
 * Returns all members grouped by user, each with their list of project roles.
 */
async function _listMembers(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { slug } = tenantCtx(req);
  const members = await memberService.listMembersGrouped(slug, req.params.projectId);
  res.json({ success: true, data: members });
}

/**
 * POST /projects/:projectId/members
 * Adds a user to the project with a specific role.
 * Client role is blocked here — use POST /projects/:id/clients/invite.
 */
async function _addMember(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!validate(req, res)) return;
  const { slug, userId: addedById, tenantId } = tenantCtx(req);
  const { userId, roleId } = req.body as { userId: string; roleId: string };

  const member = await memberService.addMember(
    slug,
    req.params.projectId,
    userId,
    roleId,
    addedById,
    tenantId
  );
  res.status(201).json({ success: true, data: member });
}

/**
 * DELETE /projects/:projectId/members/:memberId
 * Removes a single role assignment from the project.
 * Client role rows are blocked here — use DELETE /projects/:id/clients/:invitationId.
 */
async function _removeMember(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { slug } = tenantCtx(req);
  await memberService.removeMember(slug, req.params.projectId, req.params.memberId);
  res.json({ success: true, message: "Member role removed." });
}

/**
 * DELETE /projects/:projectId/members/:userId/all
 * Removes all non-client role assignments for a user from the project.
 */
async function _removeAllRoles(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { slug } = tenantCtx(req);
  await memberService.removeAllMemberRoles(slug, req.params.projectId, req.params.userId);
  res.json({ success: true, message: "All member roles removed." });
}

export const listMembers = asyncHandler(_listMembers);
export const addMember = asyncHandler(_addMember);
export const removeMember = asyncHandler(_removeMember);
export const removeAllRoles = asyncHandler(_removeAllRoles);
