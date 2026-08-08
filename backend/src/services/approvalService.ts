/**
 * src/services/approvalService.ts
 *
 * Document approval workflow state machine.
 *
 * DESIGN workflow:  DRAFT → PENDING_PM → PENDING_SA → AWAITING_PM_ACTION
 *                   → [PENDING_CONSULTANT → CONSULTANT_APPROVED →] PENDING_CLIENT → APPROVED
 *
 * FINANCE workflow: DRAFT → PENDING_PM → PENDING_FM → APPROVED
 *
 * Any stage can transition to REJECTED.
 * Cancelled approval resets the version to DRAFT.
 */

import { and, eq, desc } from "drizzle-orm";
import crypto from "crypto";
import { db } from "../config/database";
import { tenantUsers } from "../db/schema";
import { getTenantTables } from "../db/tenantSchema";
import { AppError } from "../middleware/errorHandler";
import * as notify from "./notificationService";
import { env } from "../config/env";
import { createViewUrlForVersion } from "./documentService";

// ── Helpers ───────────────────────────────────────────────────────────────────

function generateToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

function tokenExpiry(): Date {
  return new Date(Date.now() + 60 * 60 * 1000); // 1 hour
}

async function getProject(slug: string, projectId: string) {
  const { projects } = getTenantTables(slug);
  const [proj] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  if (!proj) throw new AppError(404, "PROJECT_NOT_FOUND", "Project not found.");
  return proj;
}

async function getUserInfo(userId: string): Promise<{ name: string; email: string } | null> {
  const [u] = await db
    .select({ name: tenantUsers.name, email: tenantUsers.email })
    .from(tenantUsers)
    .where(eq(tenantUsers.id, userId))
    .limit(1);
  return u ?? null;
}

async function getFileAndVersion(slug: string, fileId: string) {
  const { projectFiles, projectFileVersions } = getTenantTables(slug);
  const [file] = await db.select().from(projectFiles).where(eq(projectFiles.id, fileId)).limit(1);
  if (!file) throw new AppError(404, "FILE_NOT_FOUND", "File not found.");
  if (!file.currentVersionId) throw new AppError(409, "NO_VERSION", "File has no version.");
  const [version] = await db
    .select()
    .from(projectFileVersions)
    .where(eq(projectFileVersions.id, file.currentVersionId))
    .limit(1);
  if (!version) throw new AppError(409, "VERSION_NOT_FOUND", "Current version not found.");
  return { file, version };
}

async function getActiveRequest(slug: string, fileId: string, versionId: string) {
  const { fileApprovalRequests } = getTenantTables(slug);
  const [req] = await db
    .select()
    .from(fileApprovalRequests)
    .where(and(
      eq(fileApprovalRequests.fileId, fileId),
      eq(fileApprovalRequests.versionId, versionId),
      eq(fileApprovalRequests.status, "ACTIVE"),
    ))
    .limit(1);
  return req ?? null;
}

async function getPendingStep(slug: string, requestId: string) {
  const { fileApprovalSteps } = getTenantTables(slug);
  const [step] = await db
    .select()
    .from(fileApprovalSteps)
    .where(and(eq(fileApprovalSteps.requestId, requestId), eq(fileApprovalSteps.status, "PENDING")))
    .orderBy(fileApprovalSteps.stepOrder)
    .limit(1);
  return step ?? null;
}

function fileDetailUrl(projectId: string, fileId: string): string {
  return `${env.TENANT_APP_URL}/dashboard/projects/${projectId}/documents/files/${fileId}`;
}

// ── Request Approval ──────────────────────────────────────────────────────────

export async function requestApproval(
  slug: string,
  projectId: string,
  fileId: string,
  requestedById: string
): Promise<void> {
  const { file, version } = await getFileAndVersion(slug, fileId);
  const { projectFiles, projectFileVersions, fileApprovalRequests, fileApprovalSteps } = getTenantTables(slug);

  if (!["DRAFT", "REJECTED"].includes(version.workflowStatus)) {
    throw new AppError(409, "APPROVAL_IN_PROGRESS", "An approval is already in progress for this version.");
  }
  if (version.uploadStatus !== "AVAILABLE") {
    throw new AppError(409, "FILE_NOT_READY", "File upload is not yet confirmed.");
  }
  if (!file.documentType) {
    throw new AppError(422, "MISSING_DOCUMENT_TYPE", "Set a document type (DESIGN or FINANCE) before requesting approval.");
  }

  const proj = await getProject(slug, projectId);
  if (!proj.assignedPmId) throw new AppError(422, "NO_PM_ASSIGNED", "Assign a Project Manager before requesting approval.");

  const pm = await getUserInfo(proj.assignedPmId);
  if (!pm) throw new AppError(422, "PM_NOT_FOUND", "Assigned Project Manager user not found.");

  // Create approval request
  const [req] = await db
    .insert(fileApprovalRequests)
    .values({
      fileId,
      versionId: version.id,
      workflowType: file.documentType,
      status: "ACTIVE",
      requestedById,
    })
    .returning();

  // Create PM step (order 1)
  await db.insert(fileApprovalSteps).values({
    requestId: req.id,
    fileId,
    versionId: version.id,
    stage: "PM",
    stepOrder: 1,
    status: "PENDING",
    approverId: proj.assignedPmId,
    approverEmail: pm.email,
    approverName: pm.name,
  });

  // Update version status
  await db.update(projectFileVersions)
    .set({ workflowStatus: "PENDING_PM" })
    .where(eq(projectFileVersions.id, version.id));

  await notify.notifyApprovalRequested(
    pm.email, pm.name, file.name,
    proj.name, "Project Manager",
    fileDetailUrl(projectId, fileId)
  );
}

// ── Respond to a step (internal portal approval) ──────────────────────────────

export async function respondToStep(
  slug: string,
  projectId: string,
  fileId: string,
  responderId: string,
  decision: "APPROVE" | "REJECT",
  comment: string
): Promise<void> {
  const { file, version } = await getFileAndVersion(slug, fileId);
  const { projectFileVersions, fileApprovalRequests, fileApprovalSteps } = getTenantTables(slug);

  const activeReq = await getActiveRequest(slug, fileId, version.id);
  if (!activeReq) throw new AppError(409, "NO_ACTIVE_REQUEST", "No active approval request for this file.");

  const pendingStep = await getPendingStep(slug, activeReq.id);
  if (!pendingStep) throw new AppError(409, "NO_PENDING_STEP", "No pending step found.");

  // Verify the responder is the expected approver for this step
  if (pendingStep.approverId && pendingStep.approverId !== responderId) {
    throw new AppError(403, "NOT_APPROVER", "You are not the designated approver for this step.");
  }

  if (decision === "REJECT" && !comment?.trim()) {
    throw new AppError(422, "COMMENT_REQUIRED", "A comment is mandatory when rejecting.");
  }

  const proj = await getProject(slug, projectId);
  const responder = await getUserInfo(responderId);

  // Record the response
  await db.update(fileApprovalSteps)
    .set({
      status: decision === "APPROVE" ? "APPROVED" : "REJECTED",
      comment: comment?.trim() || null,
      respondedAt: new Date(),
      approverName: responder?.name ?? pendingStep.approverName,
    })
    .where(eq(fileApprovalSteps.id, pendingStep.id));

  if (decision === "REJECT") {
    await handleRejection(slug, projectId, fileId, file, version.id, activeReq.id, proj, pendingStep.stage, comment);
    return;
  }

  // ── Handle approval by stage ──────────────────────────────────────────────

  const wfType = activeReq.workflowType;

  if (pendingStep.stage === "PM") {
    if (wfType === "DESIGN") {
      await advanceToSA(slug, projectId, fileId, file, version, activeReq, proj);
    } else {
      await advanceToFM(slug, projectId, fileId, file, version, activeReq, proj);
    }
  } else if (pendingStep.stage === "SA") {
    // SA approved → PM must decide next action
    await db.update(projectFileVersions)
      .set({ workflowStatus: "AWAITING_PM_ACTION" })
      .where(eq(projectFileVersions.id, version.id));

    const pm = await getUserInfo(proj.assignedPmId!);
    if (pm) {
      await notify.notifyPmActionRequired(pm.email, pm.name, file.name, proj.name, fileDetailUrl(projectId, fileId));
    }
  } else if (pendingStep.stage === "FM") {
    await markFullyApproved(slug, projectId, fileId, file, version.id, activeReq.id, proj);
  } else if (pendingStep.stage === "CONSULTANT") {
    // Consultant approved → PM decides client share
    await db.update(projectFileVersions)
      .set({ workflowStatus: "CONSULTANT_APPROVED" })
      .where(eq(projectFileVersions.id, version.id));
    await db.update(fileApprovalRequests)
      .set({ updatedAt: new Date() } as any)
      .where(eq(fileApprovalRequests.id, activeReq.id));

    const pm = await getUserInfo(proj.assignedPmId!);
    if (pm) {
      await notify.notifyConsultantApproved(pm.email, pm.name, file.name, proj.name, fileDetailUrl(projectId, fileId));
    }
  }
}

// ── Cancel Approval ───────────────────────────────────────────────────────────

export async function cancelApproval(
  slug: string,
  projectId: string,
  fileId: string,
  cancelledById: string,
  userIsAdmin: boolean
): Promise<void> {
  const { file, version } = await getFileAndVersion(slug, fileId);
  const { projectFileVersions, fileApprovalRequests, fileApprovalSteps } = getTenantTables(slug);

  const activeReq = await getActiveRequest(slug, fileId, version.id);
  if (!activeReq) throw new AppError(409, "NO_ACTIVE_REQUEST", "No active approval to cancel.");

  const proj = await getProject(slug, projectId);
  const isPm = proj.assignedPmId === cancelledById;
  const isUploader = activeReq.requestedById === cancelledById;

  if (!userIsAdmin && !isPm && !isUploader) {
    throw new AppError(403, "FORBIDDEN", "Only the PM, admin, or the document uploader can cancel an approval.");
  }

  // Cancel all pending steps
  await db.update(fileApprovalSteps)
    .set({ status: "CANCELLED" })
    .where(and(eq(fileApprovalSteps.requestId, activeReq.id), eq(fileApprovalSteps.status, "PENDING")));

  await db.update(fileApprovalRequests)
    .set({ status: "CANCELLED", cancelledById, cancelledAt: new Date() })
    .where(eq(fileApprovalRequests.id, activeReq.id));

  await db.update(projectFileVersions)
    .set({ workflowStatus: "DRAFT" })
    .where(eq(projectFileVersions.id, version.id));
}

// ── Share with Consultant (PM only, after AWAITING_PM_ACTION) ─────────────────

export async function shareWithConsultant(
  slug: string,
  projectId: string,
  fileId: string,
  requesterId: string
): Promise<void> {
  const { file, version } = await getFileAndVersion(slug, fileId);
  const { projectFileVersions, fileApprovalSteps } = getTenantTables(slug);

  if (version.workflowStatus !== "AWAITING_PM_ACTION") {
    throw new AppError(409, "INVALID_STATE", "Document must be in AWAITING_PM_ACTION state.");
  }

  const proj = await getProject(slug, projectId);
  if (proj.assignedPmId !== requesterId) {
    throw new AppError(403, "FORBIDDEN", "Only the assigned Project Manager can share with a consultant.");
  }

  const activeReq = await getActiveRequest(slug, fileId, version.id);
  if (!activeReq) throw new AppError(409, "NO_ACTIVE_REQUEST", "No active approval request.");

  const isInternal = !!proj.consultantId;
  const consultantEmail = isInternal
    ? (await getUserInfo(proj.consultantId!))?.email ?? proj.consultantEmail ?? ""
    : proj.consultantEmail ?? "";
  const consultantName = isInternal
    ? (await getUserInfo(proj.consultantId!))?.name ?? "Consultant"
    : "Consultant";

  if (!consultantEmail) throw new AppError(422, "NO_CONSULTANT", "No consultant assigned to this project.");

  const token = generateToken();
  const expiresAt = tokenExpiry();
  const currentStepCount = await db
    .select({ stepOrder: fileApprovalSteps.stepOrder })
    .from(fileApprovalSteps)
    .where(eq(fileApprovalSteps.requestId, activeReq.id))
    .orderBy(desc(fileApprovalSteps.stepOrder))
    .limit(1);
  const nextOrder = (currentStepCount[0]?.stepOrder ?? 2) + 1;

  await db.insert(fileApprovalSteps).values({
    requestId: activeReq.id,
    fileId,
    versionId: version.id,
    stage: "CONSULTANT",
    stepOrder: nextOrder,
    status: "PENDING",
    approverId: proj.consultantId ?? null,
    approverEmail: consultantEmail,
    approverName: consultantName,
    magicToken: token,
    magicTokenExpiresAt: expiresAt,
  });

  await db.update(projectFileVersions)
    .set({ workflowStatus: "PENDING_CONSULTANT" })
    .where(eq(projectFileVersions.id, version.id));

  await notify.sendMagicLinkEmail(consultantEmail, consultantName, file.name, proj.name, token, "Consultant");
}

// ── Share with Client (PM only) ───────────────────────────────────────────────

export async function shareWithClient(
  slug: string,
  projectId: string,
  fileId: string,
  requesterId: string
): Promise<void> {
  const { file, version } = await getFileAndVersion(slug, fileId);
  const { projectFileVersions, fileApprovalSteps } = getTenantTables(slug);

  if (!["AWAITING_PM_ACTION", "CONSULTANT_APPROVED"].includes(version.workflowStatus)) {
    throw new AppError(409, "INVALID_STATE", "Document must be in AWAITING_PM_ACTION or CONSULTANT_APPROVED state.");
  }

  const proj = await getProject(slug, projectId);
  if (proj.assignedPmId !== requesterId) {
    throw new AppError(403, "FORBIDDEN", "Only the assigned Project Manager can share with the client.");
  }
  if (!proj.clientEmail) throw new AppError(422, "NO_CLIENT_EMAIL", "No client email on this project.");

  const activeReq = await getActiveRequest(slug, fileId, version.id);
  if (!activeReq) throw new AppError(409, "NO_ACTIVE_REQUEST", "No active approval request.");

  const token = generateToken();
  const expiresAt = tokenExpiry();
  const currentStepCount = await db
    .select({ stepOrder: fileApprovalSteps.stepOrder })
    .from(fileApprovalSteps)
    .where(eq(fileApprovalSteps.requestId, activeReq.id))
    .orderBy(desc(fileApprovalSteps.stepOrder))
    .limit(1);
  const nextOrder = (currentStepCount[0]?.stepOrder ?? 3) + 1;

  await db.insert(fileApprovalSteps).values({
    requestId: activeReq.id,
    fileId,
    versionId: version.id,
    stage: "CLIENT",
    stepOrder: nextOrder,
    status: "PENDING",
    approverEmail: proj.clientEmail,
    approverName: proj.clientName ?? "Client",
    magicToken: token,
    magicTokenExpiresAt: expiresAt,
  });

  await db.update(projectFileVersions)
    .set({ workflowStatus: "PENDING_CLIENT" })
    .where(eq(projectFileVersions.id, version.id));

  await notify.sendMagicLinkEmail(proj.clientEmail, proj.clientName ?? "Client", file.name, proj.name, token, "Client");
  if (proj.clientMobile) {
    await notify.sendMagicLinkSms(proj.clientMobile, file.name, token);
  }
}

// ── Resend Magic Link (PM only) ───────────────────────────────────────────────

export async function resendMagicLink(
  slug: string,
  projectId: string,
  fileId: string,
  requesterId: string
): Promise<void> {
  const { file, version } = await getFileAndVersion(slug, fileId);
  const { fileApprovalSteps } = getTenantTables(slug);

  if (!["PENDING_CONSULTANT", "PENDING_CLIENT"].includes(version.workflowStatus)) {
    throw new AppError(409, "INVALID_STATE", "No active external review step.");
  }

  const proj = await getProject(slug, projectId);
  if (proj.assignedPmId !== requesterId) {
    throw new AppError(403, "FORBIDDEN", "Only the PM can resend magic links.");
  }

  const activeReq = await getActiveRequest(slug, fileId, version.id);
  if (!activeReq) throw new AppError(409, "NO_ACTIVE_REQUEST", "No active approval request.");

  const pendingStep = await getPendingStep(slug, activeReq.id);
  if (!pendingStep || !pendingStep.approverEmail) {
    throw new AppError(409, "NO_PENDING_STEP", "No pending external step.");
  }

  const newToken = generateToken();
  const newExpiry = tokenExpiry();

  await db.update(fileApprovalSteps)
    .set({ magicToken: newToken, magicTokenExpiresAt: newExpiry })
    .where(eq(fileApprovalSteps.id, pendingStep.id));

  const role = pendingStep.stage === "CLIENT" ? "Client" : "Consultant";
  await notify.sendMagicLinkEmail(
    pendingStep.approverEmail,
    pendingStep.approverName ?? role,
    file.name, proj.name, newToken, role
  );

  if (pendingStep.stage === "CLIENT" && proj.clientMobile) {
    await notify.sendMagicLinkSms(proj.clientMobile, file.name, newToken);
  }
}

// ── Magic Link: Get Review Data (public) ──────────────────────────────────────

export async function getMagicLinkReview(token: string) {
  // We need to find which tenant's table contains this token.
  // Strategy: scan all tenant slugs. For large deployments use a central index.
  const allTenants = await db.select({ slug: (await import("../db/schema")).tenants.slug })
    .from((await import("../db/schema")).tenants);

  for (const { slug } of allTenants) {
    const { fileApprovalSteps, projectFiles, projectFileVersions } = getTenantTables(slug);
    const [step] = await db
      .select()
      .from(fileApprovalSteps)
      .where(eq(fileApprovalSteps.magicToken, token))
      .limit(1);

    if (!step) continue;

    if (step.status !== "PENDING") {
      throw new AppError(410, "ALREADY_RESPONDED", "This review link has already been used.");
    }
    if (step.magicTokenExpiresAt && new Date() > step.magicTokenExpiresAt) {
      throw new AppError(410, "LINK_EXPIRED", "This review link has expired. Please ask the PM to resend.");
    }

    const [file] = await db.select().from(projectFiles).where(eq(projectFiles.id, step.fileId)).limit(1);
    const [version] = file?.currentVersionId
      ? await db.select().from(projectFileVersions).where(eq(projectFileVersions.id, file.currentVersionId)).limit(1)
      : [null];

    const view = await createViewUrlForVersion(version ?? null, file?.name ?? "document");

    return {
      slug,
      step,
      file,
      version,
      stage: step.stage,
      fileName: file?.name ?? "Unknown",
      viewUrl: view?.viewUrl ?? null,
    };
  }

  throw new AppError(404, "INVALID_TOKEN", "Review link not found or expired.");
}

// ── Magic Link: Submit Decision (public) ──────────────────────────────────────

export async function submitMagicLinkReview(
  token: string,
  decision: "APPROVE" | "REJECT",
  comment: string
): Promise<void> {
  if (decision === "REJECT" && !comment?.trim()) {
    throw new AppError(422, "COMMENT_REQUIRED", "A comment is mandatory when rejecting.");
  }

  const reviewData = await getMagicLinkReview(token); // validates token + expiry
  const { slug, step, file, version } = reviewData;

  const { projectFiles, projectFileVersions, fileApprovalRequests, fileApprovalSteps } = getTenantTables(slug);

  await db.update(fileApprovalSteps)
    .set({
      status: decision === "APPROVE" ? "APPROVED" : "REJECTED",
      comment: comment?.trim() || null,
      respondedAt: new Date(),
    })
    .where(eq(fileApprovalSteps.id, step.id));

  const [fileData] = await db.select().from(projectFiles).where(eq(projectFiles.id, step.fileId)).limit(1);
  const [versionData] = await db.select().from(projectFileVersions).where(eq(projectFileVersions.id, step.versionId)).limit(1);
  const [activeReq] = await db.select().from(fileApprovalRequests)
    .where(and(eq(fileApprovalRequests.fileId, step.fileId), eq(fileApprovalRequests.versionId, step.versionId), eq(fileApprovalRequests.status, "ACTIVE")))
    .limit(1);

  if (!fileData || !versionData || !activeReq) return;

  // Find projectId from file — need to look it up
  const projId = fileData.projectId;
  const proj = await getProject(slug, projId);

  if (decision === "REJECT") {
    await handleRejection(slug, projId, step.fileId, fileData, step.versionId, activeReq.id, proj, step.stage, comment);
    return;
  }

  // Approved
  if (step.stage === "CONSULTANT") {
    await db.update(projectFileVersions)
      .set({ workflowStatus: "CONSULTANT_APPROVED" })
      .where(eq(projectFileVersions.id, step.versionId));

    const pm = await getUserInfo(proj.assignedPmId!);
    if (pm) {
      await notify.notifyConsultantApproved(pm.email, pm.name, fileData.name, proj.name, fileDetailUrl(projId, fileData.id));
    }
  } else if (step.stage === "CLIENT") {
    await markFullyApproved(slug, projId, fileData.id, fileData, step.versionId, activeReq.id, proj);
  }
}

// ── Internal transition helpers ───────────────────────────────────────────────

async function advanceToSA(
  slug: string, projectId: string, fileId: string,
  file: any, version: any, activeReq: any, proj: any
): Promise<void> {
  const { projectFileVersions, fileApprovalSteps } = getTenantTables(slug);

  if (!proj.assignedSaId) throw new AppError(422, "NO_SA_ASSIGNED", "Assign a Senior Architect to this project.");
  const sa = await getUserInfo(proj.assignedSaId);
  if (!sa) throw new AppError(422, "SA_NOT_FOUND", "Senior Architect user not found.");

  await db.insert(fileApprovalSteps).values({
    requestId: activeReq.id, fileId, versionId: version.id,
    stage: "SA", stepOrder: 2, status: "PENDING",
    approverId: proj.assignedSaId, approverEmail: sa.email, approverName: sa.name,
  });

  await db.update(projectFileVersions)
    .set({ workflowStatus: "PENDING_SA" })
    .where(eq(projectFileVersions.id, version.id));

  await notify.notifyApprovalRequested(sa.email, sa.name, file.name, proj.name, "Senior Architect", fileDetailUrl(projectId, fileId));
}

async function advanceToFM(
  slug: string, projectId: string, fileId: string,
  file: any, version: any, activeReq: any, proj: any
): Promise<void> {
  const { projectFileVersions, fileApprovalSteps } = getTenantTables(slug);

  if (!proj.assignedFmId) throw new AppError(422, "NO_FM_ASSIGNED", "Assign a Finance Manager to this project.");
  const fm = await getUserInfo(proj.assignedFmId);
  if (!fm) throw new AppError(422, "FM_NOT_FOUND", "Finance Manager user not found.");

  await db.insert(fileApprovalSteps).values({
    requestId: activeReq.id, fileId, versionId: version.id,
    stage: "FM", stepOrder: 2, status: "PENDING",
    approverId: proj.assignedFmId, approverEmail: fm.email, approverName: fm.name,
  });

  await db.update(projectFileVersions)
    .set({ workflowStatus: "PENDING_FM" })
    .where(eq(projectFileVersions.id, version.id));

  await notify.notifyApprovalRequested(fm.email, fm.name, file.name, proj.name, "Finance Manager", fileDetailUrl(projectId, fileId));
}

async function markFullyApproved(
  slug: string, projectId: string, fileId: string,
  file: any, versionId: string, requestId: string, proj: any
): Promise<void> {
  const { projectFileVersions, fileApprovalRequests } = getTenantTables(slug);

  await db.update(projectFileVersions)
    .set({ workflowStatus: "APPROVED" })
    .where(eq(projectFileVersions.id, versionId));

  await db.update(fileApprovalRequests)
    .set({ status: "COMPLETED" })
    .where(eq(fileApprovalRequests.id, requestId));

  const url = fileDetailUrl(projectId, fileId);
  const pm = proj.assignedPmId ? await getUserInfo(proj.assignedPmId) : null;
  if (pm) await notify.notifyApproved(pm.email, pm.name, file.name, proj.name, url);
}

async function handleRejection(
  slug: string, projectId: string, fileId: string,
  file: any, versionId: string, requestId: string,
  proj: any, stage: string, comment: string
): Promise<void> {
  const { projectFileVersions, fileApprovalRequests, fileApprovalSteps } = getTenantTables(slug);

  // Cancel remaining pending steps
  await db.update(fileApprovalSteps)
    .set({ status: "CANCELLED" })
    .where(and(eq(fileApprovalSteps.requestId, requestId), eq(fileApprovalSteps.status, "PENDING")));

  await db.update(fileApprovalRequests)
    .set({ status: "REJECTED" })
    .where(eq(fileApprovalRequests.id, requestId));

  await db.update(projectFileVersions)
    .set({ workflowStatus: "REJECTED" })
    .where(eq(projectFileVersions.id, versionId));

  // Notify uploader
  const uploader = await getUploaderEmail(slug, versionId);
  if (uploader) {
    await notify.notifyRejected(
      uploader.email, uploader.name, file.name, proj.name,
      "Reviewer", stage, comment, fileDetailUrl(projectId, fileId)
    );
  }
}

async function getUploaderEmail(slug: string, versionId: string) {
  const { projectFileVersions } = getTenantTables(slug);
  const [v] = await db.select({ uploadedById: projectFileVersions.uploadedById })
    .from(projectFileVersions)
    .where(eq(projectFileVersions.id, versionId))
    .limit(1);
  return v ? getUserInfo(v.uploadedById) : null;
}

// ── Get approval state for a file ─────────────────────────────────────────────

export async function getApprovalState(slug: string, fileId: string, versionId: string) {
  const { fileApprovalRequests, fileApprovalSteps } = getTenantTables(slug);

  const requests = await db
    .select()
    .from(fileApprovalRequests)
    .where(and(
      eq(fileApprovalRequests.fileId, fileId),
      eq(fileApprovalRequests.versionId, versionId),
    ))
    .orderBy(desc(fileApprovalRequests.createdAt));

  const steps: Record<string, any[]> = {};
  for (const req of requests) {
    steps[req.id] = await db
      .select()
      .from(fileApprovalSteps)
      .where(eq(fileApprovalSteps.requestId, req.id))
      .orderBy(fileApprovalSteps.stepOrder);
  }

  return { requests, steps };
}
