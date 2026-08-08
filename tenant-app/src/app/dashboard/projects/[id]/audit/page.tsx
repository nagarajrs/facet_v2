"use client";

/**
 * src/app/dashboard/projects/[id]/audit/page.tsx
 *
 * Permission audit log viewer for a project.
 * Accessible only to admins and Project Managers (backend enforces this too).
 *
 * Features:
 *   - Filter by entity type, change type, and date range
 *   - Paginated table (50 rows per page)
 *   - CSV and PDF export buttons (browser-triggered download via direct URL)
 */

import { useEffect, useState, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { getStoredUser, getToken } from "@/lib/auth";
import { auditApi, projectsApi } from "@/lib/api";
import type { AuditLogEntry } from "@/types";

const PAGE_SIZE = 50;

const CHANGE_TYPE_OPTIONS = [
  { value: "", label: "All changes" },
  { value: "SET", label: "Permission set" },
  { value: "INHERITANCE_STOPPED", label: "Inheritance stopped" },
  { value: "INHERITANCE_RESUMED", label: "Inheritance resumed" },
  { value: "BULK_PUSH_DOWN", label: "Bulk push-down" },
];

const ENTITY_TYPE_OPTIONS = [
  { value: "", label: "All entities" },
  { value: "FOLDER", label: "Folders only" },
  { value: "FILE", label: "Files only" },
];

const PERM_COLOR: Record<string, string> = {
  FULL:    "text-green-700",
  VIEWER:  "text-blue-700",
  NONE:    "text-slate-500",
  NOT_SET: "text-slate-400",
};

export default function AuditLogPage() {
  const { id: projectId } = useParams<{ id: string }>();
  const router = useRouter();
  const user = getStoredUser();

  const [projectName, setProjectName] = useState("");
  const [entries, setEntries] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);

  // Filters
  const [entityType, setEntityType] = useState<"" | "FOLDER" | "FILE">("");
  const [changeType, setChangeType] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const load = useCallback(async (pageNum = 0) => {
    setLoading(true);
    const res = await auditApi.query(projectId, {
      entityType: entityType || undefined,
      changeType: changeType || undefined,
      fromDate: fromDate || undefined,
      toDate: toDate || undefined,
      limit: PAGE_SIZE + 1,
      offset: pageNum * PAGE_SIZE,
    });
    if (res.success) {
      const rows = res.data;
      setHasMore(rows.length > PAGE_SIZE);
      setEntries(rows.slice(0, PAGE_SIZE));
    }
    setLoading(false);
  }, [projectId, entityType, changeType, fromDate, toDate]);

  useEffect(() => {
    projectsApi.getById(projectId).then((r) => { if (r.success) setProjectName(r.data.name); });
  }, [projectId]);

  useEffect(() => {
    setPage(0);
    load(0);
  }, [load]);

  function handlePage(dir: 1 | -1) {
    const next = page + dir;
    setPage(next);
    load(next);
  }

  // Programmatic download: fetches with Authorization header, then triggers save via blob URL.
  async function handleExport(format: "csv" | "pdf") {
    const token = getToken();
    const params: Record<string, string> = {};
    if (entityType) params.entityType = entityType;
    if (changeType) params.changeType = changeType;
    if (fromDate) params.fromDate = fromDate;
    if (toDate) params.toDate = toDate;

    const url = format === "csv"
      ? auditApi.csvUrl(projectId, params)
      : auditApi.pdfUrl(projectId, params);

    const res = await fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) return;

    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = `audit-${projectId}.${format}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(blobUrl);
  }

  // Redirect non-admins/PMs — backend will 403 anyway, but fail fast in UI
  if (user && !user.isAdmin && user.roleName !== "Project Manager") {
    router.replace(`/dashboard/projects/${projectId}/documents`);
    return null;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <button
          onClick={() => router.push(`/dashboard/projects/${projectId}/documents`)}
          className="text-slate-400 hover:text-slate-700"
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        <div>
          <p className="text-xs text-slate-400">{projectName}</p>
          <h1 className="text-lg font-semibold text-slate-900">Permission Audit Log</h1>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {(["csv", "pdf"] as const).map((fmt) => (
            <button
              key={fmt}
              onClick={() => handleExport(fmt)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              {fmt.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 bg-white border border-slate-200 rounded-xl px-4 py-3">
        <div className="flex items-center gap-2">
          <label className="text-xs font-medium text-slate-600">Entity</label>
          <select
            value={entityType}
            onChange={(e) => setEntityType(e.target.value as "" | "FOLDER" | "FILE")}
            className="text-sm border border-slate-300 rounded-lg px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-brand-400"
          >
            {ENTITY_TYPE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs font-medium text-slate-600">Change</label>
          <select
            value={changeType}
            onChange={(e) => setChangeType(e.target.value)}
            className="text-sm border border-slate-300 rounded-lg px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-brand-400"
          >
            {CHANGE_TYPE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs font-medium text-slate-600">From</label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="text-sm border border-slate-300 rounded-lg px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-brand-400"
          />
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs font-medium text-slate-600">To</label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="text-sm border border-slate-300 rounded-lg px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-brand-400"
          />
        </div>

        {(entityType || changeType || fromDate || toDate) && (
          <button
            onClick={() => { setEntityType(""); setChangeType(""); setFromDate(""); setToDate(""); }}
            className="text-xs text-slate-500 hover:text-slate-700 underline"
          >
            Clear filters
          </button>
        )}
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center h-48">
            <div className="w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : entries.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <p className="text-sm text-slate-400">No audit entries found.</p>
            {(entityType || changeType || fromDate || toDate) && (
              <p className="text-xs text-slate-300 mt-1">Try clearing your filters.</p>
            )}
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                {["When", "Entity", "Path", "Role", "Change", "Previous", "New", "By"].map((h) => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {entries.map((e) => (
                <tr key={e.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                    {new Date(e.changedAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                        e.entityType === "FOLDER"
                          ? "bg-amber-100 text-amber-700"
                          : "bg-slate-100 text-slate-600"
                      }`}>
                        {e.entityType}
                      </span>
                      <span className="text-sm font-medium text-slate-800 truncate max-w-[120px]">
                        {e.entityName}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-400 max-w-[160px] truncate" title={e.entityPath}>
                    {e.entityPath}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">{e.roleName}</td>
                  <td className="px-4 py-3">
                    <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                      e.changeType === "SET"                   ? "bg-brand-50 text-brand-700" :
                      e.changeType === "INHERITANCE_STOPPED"   ? "bg-orange-100 text-orange-700" :
                      e.changeType === "INHERITANCE_RESUMED"   ? "bg-green-100 text-green-700" :
                      e.changeType === "BULK_PUSH_DOWN"        ? "bg-purple-100 text-purple-700" :
                                                                 "bg-slate-100 text-slate-600"
                    }`}>
                      {e.changeType.replace(/_/g, " ")}
                    </span>
                  </td>
                  <td className={`px-4 py-3 text-xs font-medium ${PERM_COLOR[e.previousPermission ?? ""] ?? "text-slate-400"}`}>
                    {e.previousPermission ?? "—"}
                  </td>
                  <td className={`px-4 py-3 text-xs font-medium ${PERM_COLOR[e.newPermission] ?? "text-slate-600"}`}>
                    {e.newPermission}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500 truncate max-w-[120px]">
                    {e.changedByName}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination */}
      {(page > 0 || hasMore) && (
        <div className="flex items-center justify-between text-sm text-slate-600">
          <span>
            Showing rows {page * PAGE_SIZE + 1}–{page * PAGE_SIZE + entries.length}
          </span>
          <div className="flex gap-2">
            <button
              onClick={() => handlePage(-1)}
              disabled={page === 0}
              className="px-3 py-1.5 border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              onClick={() => handlePage(1)}
              disabled={!hasMore}
              className="px-3 py-1.5 border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
