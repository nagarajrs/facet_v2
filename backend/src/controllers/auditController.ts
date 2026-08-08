/**
 * src/controllers/auditController.ts
 *
 * Handles permission audit log queries and exports (CSV, PDF).
 * All routes require tenantAuth; exports are available to any project member
 * (the data is scoped to a single project they're already authorised to access).
 */

import { Response } from "express";
import { AuthenticatedRequest } from "../types";
import * as auditService from "../services/auditService";
import { assertProjectMember } from "../services/permissionService";
import { asyncHandler } from "../middleware/asyncHandler";

function tenantCtx(req: AuthenticatedRequest) {
  return {
    slug: req.tenantUser!.tenantSlug,
    userId: req.tenantUser!.userId,
    isAdmin: req.tenantUser!.isAdmin,
    name: req.tenantUser!.name,
    tenantId: req.tenantUser!.tenantId,
  };
}

/**
 * GET /projects/:projectId/audit
 *
 * Query parameters (all optional):
 *   entityId, entityType, changeType, fromDate, toDate, limit, offset
 */
async function _getAuditLog(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { slug, userId, isAdmin } = tenantCtx(req);
  const { projectId } = req.params;

  if (!isAdmin) {
    await assertProjectMember(slug, projectId, userId);
  }

  const {
    entityId,
    entityType,
    changeType,
    fromDate: fromStr,
    toDate: toStr,
    limit: limitStr,
    offset: offsetStr,
  } = req.query as Record<string, string | undefined>;

  const rows = await auditService.queryAuditLog(slug, {
    projectId,
    entityId,
    entityType: entityType as "FOLDER" | "FILE" | undefined,
    changeType,
    fromDate: fromStr ? new Date(fromStr) : undefined,
    toDate: toStr ? new Date(toStr) : undefined,
    limit: limitStr ? parseInt(limitStr, 10) : 500,
    offset: offsetStr ? parseInt(offsetStr, 10) : 0,
  });

  res.json({ success: true, data: rows });
}

/**
 * GET /projects/:projectId/audit/export/csv
 * Downloads the audit log as a CSV file.
 */
async function _exportAuditCsv(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { slug, userId, isAdmin } = tenantCtx(req);
  const { projectId } = req.params;

  if (!isAdmin) {
    await assertProjectMember(slug, projectId, userId);
  }

  const {
    entityId,
    entityType,
    changeType,
    fromDate: fromStr,
    toDate: toStr,
  } = req.query as Record<string, string | undefined>;

  const rows = await auditService.queryAuditLog(slug, {
    projectId,
    entityId,
    entityType: entityType as "FOLDER" | "FILE" | undefined,
    changeType,
    fromDate: fromStr ? new Date(fromStr) : undefined,
    toDate: toStr ? new Date(toStr) : undefined,
    limit: 10_000,
  });

  const csv = auditService.buildCsv(rows);
  const filename = `permission-audit-${projectId}-${new Date().toISOString().substring(0, 10)}.csv`;

  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send(csv);
}

/**
 * GET /projects/:projectId/audit/export/pdf
 * Downloads the audit log as a PDF with a cover page.
 */
async function _exportAuditPdf(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { slug, userId, isAdmin, name: exportedByName, tenantId } = tenantCtx(req);
  const { projectId } = req.params;

  if (!isAdmin) {
    await assertProjectMember(slug, projectId, userId);
  }

  const {
    entityId,
    entityType,
    changeType,
    fromDate: fromStr,
    toDate: toStr,
  } = req.query as Record<string, string | undefined>;

  const fromDate = fromStr ? new Date(fromStr) : undefined;
  const toDate = toStr ? new Date(toStr) : undefined;

  const rows = await auditService.queryAuditLog(slug, {
    projectId,
    entityId,
    entityType: entityType as "FOLDER" | "FILE" | undefined,
    changeType,
    fromDate,
    toDate,
    limit: 10_000,
  });

  // Resolve project name and tenant name for the cover page
  const { getTenantTables } = await import("../db/tenantSchema");
  const { db } = await import("../config/database");
  const { eq } = await import("drizzle-orm");
  const { projects } = getTenantTables(slug);

  const [proj] = await db
    .select({ name: projects.name })
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1);

  const tenantName = await auditService.getTenantName(tenantId);

  const pdfBuffer = await auditService.buildPdf(rows, {
    projectName: proj?.name ?? projectId,
    tenantName,
    exportedByName,
    fromDate,
    toDate,
  });

  const filename = `permission-audit-${projectId}-${new Date().toISOString().substring(0, 10)}.pdf`;

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send(pdfBuffer);
}

export const getAuditLog = asyncHandler(_getAuditLog);
export const exportAuditCsv = asyncHandler(_exportAuditCsv);
export const exportAuditPdf = asyncHandler(_exportAuditPdf);
