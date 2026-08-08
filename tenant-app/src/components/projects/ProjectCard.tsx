"use client";

/**
 * src/components/projects/ProjectCard.tsx
 *
 * Card view for a single project. Used in the card-grid layout on /projects.
 * Shows name, client, location, budget, handover date, and a progress bar.
 */

import Link from "next/link";
import { Pencil, Trash2, MapPin, Calendar, IndianRupee, FolderOpen, Users } from "lucide-react";
import { getStoredUser } from "@/lib/auth";
import { canManageBudgetAccess } from "@/types";
import BudgetValue from "./BudgetValue";
import type { Project } from "@/types";

interface ProjectCardProps {
  project: Project;
  onEdit: (project: Project) => void;
  onDelete: (project: Project) => void;
  onManageBudgetAccess: (project: Project) => void;
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function progressColor(pct: number): string {
  if (pct >= 70) return "#22c55e";
  if (pct >= 40) return "#f59e0b";
  return "#ef4444";
}

export default function ProjectCard({ project, onEdit, onDelete, onManageBudgetAccess }: ProjectCardProps) {
  const currentUser = getStoredUser();
  const done = project.tasksDone ?? 0;
  const total = project.tasksTotal ?? 0;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  const barColor = progressColor(pct);

  return (
    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden hover:shadow-sm transition-shadow flex flex-col">
      {/* Top accent bar */}
      <div className="h-1 w-full" style={{ backgroundColor: barColor }} />

      <div className="p-5 flex flex-col flex-1">
        {/* Name + Actions */}
        <div className="flex items-start justify-between gap-2 mb-1">
          <Link
            href={`/dashboard/tasks?projectId=${project.id}`}
            className="font-semibold text-gray-900 text-sm leading-snug hover:underline"
          >
            {project.name}
          </Link>
          <div className="flex gap-1 shrink-0">
            <Link
              href={`/dashboard/projects/${project.id}/documents`}
              className="p-1.5 rounded-lg text-gray-400 hover:text-amber-600 hover:bg-amber-50 transition-colors"
              title="Documents"
            >
              <FolderOpen className="w-3.5 h-3.5" />
            </Link>
            {canManageBudgetAccess(currentUser, project) && (
              <button
                onClick={() => onManageBudgetAccess(project)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-emerald-600 hover:bg-emerald-50 transition-colors"
                title="Budget access"
              >
                <Users className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              onClick={() => onEdit(project)}
              className="p-1.5 rounded-lg text-gray-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => onDelete(project)}
              className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Client */}
        {project.clientName && (
          <p className="text-xs text-gray-400 mb-3">{project.clientName}</p>
        )}

        {/* Details */}
        <div className="space-y-1.5 text-xs text-gray-500 flex-1">
          {project.location && (
            <div className="flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{project.location}</span>
            </div>
          )}
          <div className="flex items-center gap-1.5">
            <IndianRupee className="w-3.5 h-3.5 shrink-0" />
            <BudgetValue
              project={project}
              formatted={project.budget ? `${parseFloat(project.budget).toFixed(2)} Cr` : "—"}
            />
          </div>
          {project.handoverDate && (
            <div className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 shrink-0" />
              <span>{formatDate(project.handoverDate)}</span>
            </div>
          )}
          {project.assignedPmName && (
            <div className="text-xs text-gray-400 mt-1">
              PM: {project.assignedPmName}
            </div>
          )}
        </div>

        {/* Progress */}
        <div className="mt-4">
          <div className="flex items-center justify-between text-xs text-gray-400 mb-1">
            <span>Progress</span>
            <span className="tabular-nums">
              {done}/{total} tasks
            </span>
          </div>
          <div className="bg-gray-100 rounded-full h-1.5 overflow-hidden">
            <div
              className="h-full rounded-full transition-all"
              style={{ width: `${pct}%`, backgroundColor: barColor }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Placeholder card for the "+ Add Project" slot at the end of the grid. */
export function AddProjectCard({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="bg-white border-2 border-dashed border-gray-200 rounded-xl p-5 flex flex-col items-center justify-center gap-2 text-gray-400 hover:border-gray-300 hover:text-gray-500 hover:bg-gray-50 transition-all min-h-[180px]"
    >
      <span className="text-2xl font-light">+</span>
      <span className="text-sm font-medium">Add Project</span>
    </button>
  );
}
