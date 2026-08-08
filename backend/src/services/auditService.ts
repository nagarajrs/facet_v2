/**
 * src/services/auditService.ts
 *
 * Queries the permission_audit_log table and exports results as CSV or PDF.
 *
 * Filters:
 *   projectId  — required; scopes the log to a single project.
 *   entityId   — optional; drill into a specific folder or file.
 *   entityType — optional; FOLDER | FILE.
 *   changeType — optional; SET | INHERITANCE_STOPPED | INHERITANCE_RESUMED | BULK_PUSH_DOWN.
 *   fromDate   — optional; inclusive lower bound on changedAt.
 *   toDate     — optional; inclusive upper bound on changedAt.
 *   limit      — max rows returned (default 500).
 *   offset     — pagination offset (default 0).
 *
 * PDF layout:
 *   Page 1 — cover (project name, tenant, date range, exported-by, export timestamp).
 *   Page 2+ — table of audit entries, 20 rows per page.
 */

import { eq, and, gte, lte, SQL } from "drizzle-orm";
import PDFDocument from "pdfkit";
import { db } from "../config/database";
import { tenants } from "../db/schema";
import { getTenantTables } from "../db/tenantSchema";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface AuditQueryOptions {
  projectId: string;
  entityId?: string;
  entityType?: "FOLDER" | "FILE";
  changeType?: string;
  fromDate?: Date;
  toDate?: Date;
  limit?: number;
  offset?: number;
}

export interface AuditRow {
  id: string;
  entityType: string;
  entityId: string;
  entityName: string;
  entityPath: string;
  roleId: string;
  roleName: string;
  previousPermission: string | null;
  newPermission: string;
  changeType: string;
  changedById: string;
  changedByName: string;
  changedAt: Date;
}

export interface AuditExportMeta {
  projectName: string;
  tenantName: string;
  exportedByName: string;
  fromDate?: Date;
  toDate?: Date;
}

// ── Query ─────────────────────────────────────────────────────────────────────

export async function queryAuditLog(
  slug: string,
  options: AuditQueryOptions
): Promise<AuditRow[]> {
  const { permissionAuditLog } = getTenantTables(slug);
  const { projectId, entityId, entityType, changeType, fromDate, toDate, limit = 500, offset = 0 } = options;

  const conditions: SQL[] = [eq(permissionAuditLog.projectId, projectId)];
  if (entityId) conditions.push(eq(permissionAuditLog.entityId, entityId));
  if (entityType) conditions.push(eq(permissionAuditLog.entityType, entityType));
  if (changeType) conditions.push(eq(permissionAuditLog.changeType, changeType));
  if (fromDate) conditions.push(gte(permissionAuditLog.changedAt, fromDate));
  if (toDate) conditions.push(lte(permissionAuditLog.changedAt, toDate));

  const rows = await db
    .select({
      id: permissionAuditLog.id,
      entityType: permissionAuditLog.entityType,
      entityId: permissionAuditLog.entityId,
      entityName: permissionAuditLog.entityName,
      entityPath: permissionAuditLog.entityPath,
      roleId: permissionAuditLog.roleId,
      roleName: permissionAuditLog.roleName,
      previousPermission: permissionAuditLog.previousPermission,
      newPermission: permissionAuditLog.newPermission,
      changeType: permissionAuditLog.changeType,
      changedById: permissionAuditLog.changedById,
      changedByName: permissionAuditLog.changedByName,
      changedAt: permissionAuditLog.changedAt,
    })
    .from(permissionAuditLog)
    .where(and(...conditions))
    .orderBy(permissionAuditLog.changedAt)
    .limit(limit)
    .offset(offset);

  return rows as AuditRow[];
}

/** Resolves tenant display name from the public tenants table. */
export async function getTenantName(tenantId: string): Promise<string> {
  const [row] = await db
    .select({ name: tenants.name })
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .limit(1);
  return row?.name ?? tenantId;
}

// ── CSV export ────────────────────────────────────────────────────────────────

const CSV_HEADERS = [
  "Date",
  "Entity Type",
  "Entity Name",
  "Entity Path",
  "Role",
  "Previous Permission",
  "New Permission",
  "Change Type",
  "Changed By",
];

function escapeCsv(value: string | null | undefined): string {
  const str = value ?? "";
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsv(rows: AuditRow[]): string {
  const lines: string[] = [CSV_HEADERS.join(",")];
  for (const row of rows) {
    lines.push([
      escapeCsv(row.changedAt.toISOString()),
      escapeCsv(row.entityType),
      escapeCsv(row.entityName),
      escapeCsv(row.entityPath),
      escapeCsv(row.roleName),
      escapeCsv(row.previousPermission),
      escapeCsv(row.newPermission),
      escapeCsv(row.changeType),
      escapeCsv(row.changedByName),
    ].join(","));
  }
  return lines.join("\r\n");
}

// ── PDF export ────────────────────────────────────────────────────────────────

const COL_WIDTHS = [110, 45, 90, 115, 80, 60, 60, 100, 90]; // total ≈ 750 pts (A4 landscape)
const TABLE_HEADERS = [
  "Date & Time",
  "Entity",
  "Name",
  "Path",
  "Role",
  "Previous",
  "New",
  "Change",
  "Changed By",
];

const PAGE_W = 841.89; // A4 landscape width in points
const PAGE_H = 595.28;
const MARGIN = 36;
const TABLE_X = MARGIN;
const TABLE_Y_START = 80;
const ROW_H = 22;
const ROWS_PER_PAGE = Math.floor((PAGE_H - TABLE_Y_START - MARGIN) / ROW_H) - 1; // ~20

function formatDate(d: Date): string {
  return d.toISOString().replace("T", " ").substring(0, 19);
}

function drawTableHeader(doc: PDFKit.PDFDocument, y: number): void {
  doc.save().fillColor("#1e3a5f").rect(TABLE_X, y, PAGE_W - MARGIN * 2, ROW_H).fill().restore();
  doc.fillColor("white").fontSize(7).font("Helvetica-Bold");

  let x = TABLE_X;
  for (let i = 0; i < TABLE_HEADERS.length; i++) {
    doc.text(TABLE_HEADERS[i], x + 3, y + 6, { width: COL_WIDTHS[i] - 6, lineBreak: false });
    x += COL_WIDTHS[i];
  }
}

function drawTableRow(doc: PDFKit.PDFDocument, row: AuditRow, y: number, odd: boolean): void {
  if (odd) {
    doc.save().fillColor("#f5f7fa").rect(TABLE_X, y, PAGE_W - MARGIN * 2, ROW_H).fill().restore();
  }

  doc.fillColor("#222").fontSize(6.5).font("Helvetica");

  const cells = [
    formatDate(row.changedAt),
    row.entityType,
    row.entityName,
    row.entityPath,
    row.roleName,
    row.previousPermission ?? "—",
    row.newPermission,
    row.changeType.replace(/_/g, " "),
    row.changedByName,
  ];

  let x = TABLE_X;
  for (let i = 0; i < cells.length; i++) {
    doc.text(cells[i], x + 3, y + 7, { width: COL_WIDTHS[i] - 6, lineBreak: false, ellipsis: true });
    x += COL_WIDTHS[i];
  }

  // row bottom border
  doc.save().strokeColor("#d0d7de").lineWidth(0.3)
    .moveTo(TABLE_X, y + ROW_H).lineTo(PAGE_W - MARGIN, y + ROW_H).stroke().restore();
}

export function buildPdf(rows: AuditRow[], meta: AuditExportMeta): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: MARGIN, autoFirstPage: false });
    const chunks: Buffer[] = [];

    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    // ── Cover page ────────────────────────────────────────────────────────────
    doc.addPage();

    // Header band
    doc.save().fillColor("#1e3a5f").rect(0, 0, PAGE_W, 110).fill().restore();

    doc.fillColor("white").fontSize(26).font("Helvetica-Bold")
      .text("Permission Audit Report", MARGIN, 32, { align: "left" });
    doc.fontSize(11).font("Helvetica").fillColor("#a8c4e0")
      .text("Archline — Document Permissions", MARGIN, 66);

    // Meta block
    const metaY = 140;
    const metaLineH = 24;
    const labelX = MARGIN;
    const valueX = MARGIN + 130;

    const dateRangeStr = meta.fromDate && meta.toDate
      ? `${formatDate(meta.fromDate)} → ${formatDate(meta.toDate)}`
      : meta.fromDate
      ? `From ${formatDate(meta.fromDate)}`
      : meta.toDate
      ? `Until ${formatDate(meta.toDate)}`
      : "All time";

    const metaLines: [string, string][] = [
      ["Project", meta.projectName],
      ["Tenant", meta.tenantName],
      ["Date Range", dateRangeStr],
      ["Total Entries", String(rows.length)],
      ["Exported By", meta.exportedByName],
      ["Export Date", formatDate(new Date())],
    ];

    doc.font("Helvetica-Bold").fontSize(9).fillColor("#555");
    for (let i = 0; i < metaLines.length; i++) {
      const y = metaY + i * metaLineH;
      doc.text(metaLines[i][0], labelX, y);
      doc.font("Helvetica").fillColor("#111").text(metaLines[i][1], valueX, y);
      doc.font("Helvetica-Bold").fillColor("#555");
    }

    // Footer line
    doc.save().strokeColor("#1e3a5f").lineWidth(1)
      .moveTo(MARGIN, PAGE_H - 50).lineTo(PAGE_W - MARGIN, PAGE_H - 50).stroke().restore();
    doc.fillColor("#888").fontSize(8).font("Helvetica")
      .text("Confidential — for internal use only", MARGIN, PAGE_H - 38, { align: "center" });

    if (rows.length === 0) {
      doc.addPage();
      doc.fillColor("#888").fontSize(14).font("Helvetica")
        .text("No audit entries match the selected filters.", MARGIN, PAGE_H / 2 - 20, { align: "center" });
      doc.end();
      return;
    }

    // ── Data pages ────────────────────────────────────────────────────────────
    let pageRowCount = 0;
    let currentY = TABLE_Y_START;

    for (let i = 0; i < rows.length; i++) {
      if (pageRowCount === 0) {
        doc.addPage();
        // Page header
        doc.fillColor("#1e3a5f").fontSize(9).font("Helvetica-Bold")
          .text(`${meta.projectName} — Permission Audit Log`, MARGIN, 18);
        doc.fillColor("#888").fontSize(7).font("Helvetica")
          .text(`Page ${doc.bufferedPageRange().start + 1}`, PAGE_W - MARGIN - 40, 18);

        currentY = TABLE_Y_START;
        drawTableHeader(doc, currentY);
        currentY += ROW_H;
      }

      drawTableRow(doc, rows[i], currentY, i % 2 === 0);
      currentY += ROW_H;
      pageRowCount++;

      if (pageRowCount >= ROWS_PER_PAGE) {
        pageRowCount = 0;
      }
    }

    doc.end();
  });
}
