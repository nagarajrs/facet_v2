/**
 * src/controllers/approvalController.ts
 *
 * HTTP handlers for the document approval workflow.
 * All internal (tenant-auth) endpoints extract tenant context from the JWT.
 * Public (magic link) endpoints are unauthenticated.
 */

import { Request, Response } from "express";
import { AuthenticatedRequest } from "../types";
import * as approval from "../services/approvalService";
import { asyncHandler } from "../middleware/asyncHandler";

function tenantCtx(req: AuthenticatedRequest) {
  return {
    slug: req.tenantUser!.tenantSlug,
    userId: req.tenantUser!.userId,
    isAdmin: req.tenantUser!.isAdmin,
  };
}

// ── Internal tenant endpoints ─────────────────────────────────────────────────

/** POST /api/tenant/projects/:projectId/documents/files/:fileId/request-approval */
async function _requestApproval(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { slug, userId } = tenantCtx(req);
  await approval.requestApproval(slug, req.params.projectId, req.params.fileId, userId);
  res.json({ success: true, message: "Approval requested. The Project Manager has been notified." });
}

/** POST /api/tenant/projects/:projectId/documents/files/:fileId/respond */
async function _respondToStep(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { slug, userId } = tenantCtx(req);
  const { decision, comment } = req.body as { decision: "APPROVE" | "REJECT"; comment: string };
  await approval.respondToStep(slug, req.params.projectId, req.params.fileId, userId, decision, comment ?? "");
  res.json({ success: true, message: `Decision recorded: ${decision}.` });
}

/** POST /api/tenant/projects/:projectId/documents/files/:fileId/cancel-approval */
async function _cancelApproval(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { slug, userId, isAdmin } = tenantCtx(req);
  await approval.cancelApproval(slug, req.params.projectId, req.params.fileId, userId, isAdmin);
  res.json({ success: true, message: "Approval cancelled. Document returned to DRAFT." });
}

/** POST /api/tenant/projects/:projectId/documents/files/:fileId/share-consultant */
async function _shareWithConsultant(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { slug, userId } = tenantCtx(req);
  await approval.shareWithConsultant(slug, req.params.projectId, req.params.fileId, userId);
  res.json({ success: true, message: "Document shared with consultant. Magic link sent." });
}

/** POST /api/tenant/projects/:projectId/documents/files/:fileId/share-client */
async function _shareWithClient(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { slug, userId } = tenantCtx(req);
  await approval.shareWithClient(slug, req.params.projectId, req.params.fileId, userId);
  res.json({ success: true, message: "Document shared with client. Magic link sent." });
}

/** POST /api/tenant/projects/:projectId/documents/files/:fileId/resend-link */
async function _resendMagicLink(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { slug, userId } = tenantCtx(req);
  await approval.resendMagicLink(slug, req.params.projectId, req.params.fileId, userId);
  res.json({ success: true, message: "Magic link resent." });
}

/** GET /api/tenant/projects/:projectId/documents/files/:fileId/approval-state */
async function _getApprovalState(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { slug } = tenantCtx(req);
  const { versionId } = req.query as { versionId: string };
  const state = await approval.getApprovalState(slug, req.params.fileId, versionId);
  res.json({ success: true, data: state });
}

// ── Public magic link endpoints ───────────────────────────────────────────────

/** GET /api/public/review/:token */
async function _getMagicLinkReview(req: Request, res: Response): Promise<void> {
  const { token } = req.params;
  const data = await approval.getMagicLinkReview(token);
  // Never expose the magic token itself in the response
  const { step, ...rest } = data;
  const { magicToken, magicTokenExpiresAt, ...safeStep } = step;
  res.json({ success: true, data: { ...rest, step: safeStep } });
}

/** POST /api/public/review/:token */
async function _submitMagicLinkReview(req: Request, res: Response): Promise<void> {
  const { token } = req.params;
  const { decision, comment } = req.body as { decision: "APPROVE" | "REJECT"; comment?: string };
  await approval.submitMagicLinkReview(token, decision, comment ?? "");
  res.json({ success: true, message: `Thank you. Your response has been recorded: ${decision}.` });
}

export const requestApproval = asyncHandler(_requestApproval);
export const respondToStep = asyncHandler(_respondToStep);
export const cancelApproval = asyncHandler(_cancelApproval);
export const shareWithConsultant = asyncHandler(_shareWithConsultant);
export const shareWithClient = asyncHandler(_shareWithClient);
export const resendMagicLink = asyncHandler(_resendMagicLink);
export const getApprovalState = asyncHandler(_getApprovalState);
export const getMagicLinkReview = asyncHandler(_getMagicLinkReview);
export const submitMagicLinkReview = asyncHandler(_submitMagicLinkReview);
