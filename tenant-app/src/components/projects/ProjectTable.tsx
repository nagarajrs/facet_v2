"use client";

/**
 * src/components/projects/ProjectTable.tsx
 *
 * Table view for the projects list.
 * Columns: S.NO, PROJECT NAME, LOCATION, BUDGET (₹ Cr), HANDOVER, PROGRESS, ACTIONS.
 * Progress bar colour: green ≥70%, amber 40-69%, red <40%.
 */

import Link from "next/link";
import { Pencil, Trash2, FolderOpen, Users } from "lucide-react";
import { getStoredUser } from "@/lib/auth";
import { canManageBudgetAccess } from "@/types";
import BudgetValue from "./BudgetValue";
import type { Project } from "@/types";

interface ProjectTableProps {
  projects: Project[];
  onEdit: (project: Project) => void;
  onDelete: (project: Project) => void;
  onManageBudgetAccess: (project: Project) => void;
  offset: number; // page offset for S.NO
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatBudget(val: string | null): string {
  if (!val) return "—";
  const n = parseFloat(val);
  return isNaN(n) ? "—" : `₹ ${n.toFixed(2)} Cr`;
}

function progressColor(pct: number): string {
  if (pct >= 70) return "#22c55e"; // green-500
  if (pct >= 40) return "#f59e0b"; // amber-500
  return "#ef4444"; // red-500
}

export default function ProjectTable({
  projects,
  onEdit,
  onDelete,
  onManageBudgetAccess,
  offset,
}: ProjectTableProps) {
  const currentUser = getStoredUser();

  if (projects.length === 0) {
    return (
      <div className="bg-white border border-gray-200 rounded-xl flex items-center justify-center py-20">
        <p className="text-sm text-gray-400">No projects found.</p>
      </div>
    );
  }

  return (
    <div className="bg-white border border-gray-200 rounded-xl overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-gray-200 bg-gray-50">
            {["S.NO", "PROJECT NAME", "LOCATION", "BUDGET", "HANDOVER", "PROGRESS", "ACTIONS"].map(
              (h) => (
                <th
                  key={h}
                  className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap"
                >
                  {h}
                </th>
              )
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {projects.map((project, idx) => {
            const done = project.tasksDone ?? 0;
            const total = project.tasksTotal ?? 0;
            const pct = total > 0 ? Math.round((done / total) * 100) : 0;
            const color = progressColor(pct);

            return (
              <tr key={project.id} className="hover:bg-gray-50 transition-colors">
                {/* S.NO */}
                <td className="px-4 py-3 text-gray-500 tabular-nums">
                  {offset + idx + 1}
                </td>

                {/* PROJECT NAME */}
                <td className="px-4 py-3">
                  <Link
                    href={`/dashboard/tasks?projectId=${project.id}`}
                    className="font-medium text-gray-900 hover:underline max-w-[200px] truncate block"
                  >
                    {project.name}
                  </Link>
                  {project.clientName && (
                    <div className="text-xs text-gray-400 mt-0.5 truncate">
                      {project.clientName}
                    </div>
                  )}
                </td>

                {/* LOCATION */}
                <td className="px-4 py-3 text-gray-600 max-w-[140px] truncate">
                  {project.location ?? "—"}
                </td>

                {/* BUDGET */}
                <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                  <BudgetValue project={project} formatted={formatBudget(project.budget)} />
                </td>

                {/* HANDOVER */}
                <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                  {formatDate(project.handoverDate)}
                </td>

                {/* PROGRESS */}
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2 min-w-[100px]">
                    <div className="flex-1 bg-gray-100 rounded-full h-1.5 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${pct}%`, backgroundColor: color }}
                      />
                    </div>
                    <span className="text-xs text-gray-500 tabular-nums whitespace-nowrap">
                      {done}/{total}
                    </span>
                  </div>
                </td>

                {/* ACTIONS */}
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/dashboard/projects/${project.id}/documents`}
                      className="p-1.5 rounded-lg text-gray-400 hover:text-amber-600 hover:bg-amber-50 transition-colors"
                      title="Documents"
                    >
                      <FolderOpen className="w-4 h-4" />
                    </Link>
                    {canManageBudgetAccess(currentUser, project) && (
                      <button
                        onClick={() => onManageBudgetAccess(project)}
                        className="p-1.5 rounded-lg text-gray-400 hover:text-emerald-600 hover:bg-emerald-50 transition-colors"
                        title="Budget access"
                      >
                        <Users className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      onClick={() => onEdit(project)}
                      className="p-1.5 rounded-lg text-gray-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                      title="Edit"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => onDelete(project)}
                      className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                      title="Delete"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
