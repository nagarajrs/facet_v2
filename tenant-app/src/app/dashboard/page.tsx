"use client";

/**
 * src/app/dashboard/page.tsx
 *
 * Tenant dashboard — overview of project health, task status,
 * employee headcount, and recent activity.
 */

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  FolderKanban,
  CheckSquare,
  Users,
  AlertTriangle,
  Loader2,
  ArrowRight,
} from "lucide-react";
import { dashboardApi } from "@/lib/api";
import type { DashboardSummary, TaskStatus, TaskPriority } from "@/types";

// ── Helpers ───────────────────────────────────────────────────────────────────

function progressColor(pct: number): string {
  if (pct >= 70) return "#22c55e";
  if (pct >= 40) return "#f59e0b";
  return "#ef4444";
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

const STATUS_LABEL: Record<TaskStatus, string> = {
  TODO: "To Do",
  IN_PROGRESS: "In Progress",
  DONE: "Done",
  BLOCKED: "Blocked",
};

const STATUS_STYLE: Record<TaskStatus, string> = {
  TODO: "bg-gray-100 text-gray-600",
  IN_PROGRESS: "bg-blue-100 text-blue-700",
  DONE: "bg-green-100 text-green-700",
  BLOCKED: "bg-red-100 text-red-700",
};

const PRIORITY_STYLE: Record<TaskPriority, string> = {
  LOW: "bg-slate-100 text-slate-600",
  MEDIUM: "bg-amber-100 text-amber-700",
  HIGH: "bg-red-100 text-red-700",
};

// ── Sub-components ────────────────────────────────────────────────────────────

interface StatCardProps {
  label: string;
  value: number;
  sub?: string;
  Icon: React.ElementType;
  href?: string;
  danger?: boolean;
}

function StatCard({ label, value, sub, Icon, href, danger }: StatCardProps) {
  const card = (
    <div
      className={`bg-white border rounded-xl p-5 flex items-center gap-4 transition ${
        href ? "hover:shadow-sm cursor-pointer" : ""
      } ${danger && value > 0 ? "border-red-200" : "border-gray-200"}`}
    >
      <div
        className="w-11 h-11 rounded-lg flex items-center justify-center shrink-0"
        style={{
          backgroundColor: danger && value > 0
            ? "#fee2e2"
            : "color-mix(in srgb, var(--color-primary) 12%, white)",
        }}
      >
        <Icon
          className="w-5 h-5"
          style={{ color: danger && value > 0 ? "#dc2626" : "var(--color-primary)" }}
        />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-medium text-gray-500 uppercase tracking-wide">
          {label}
        </p>
        <p
          className={`text-2xl font-bold mt-0.5 ${
            danger && value > 0 ? "text-red-600" : "text-gray-900"
          }`}
        >
          {value}
        </p>
        {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
      </div>
      {href && (
        <ArrowRight className="w-4 h-4 text-gray-300 shrink-0" />
      )}
    </div>
  );

  return href ? <Link href={href}>{card}</Link> : card;
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function DashboardPage() {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    dashboardApi.getSummary().then((res) => {
      if (res.success) setData(res.data);
      else setError(res.error.message);
      setLoading(false);
    });
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-32">
        <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
        {error ?? "Failed to load dashboard."}
      </div>
    );
  }

  const taskTotal = data.totalTasks;

  const taskBreakdown: { label: string; count: number; color: string; href: string }[] = [
    { label: "To Do",       count: data.tasksTodo,        color: "#94a3b8", href: "/dashboard/tasks?status=TODO"        },
    { label: "In Progress", count: data.tasksInProgress,  color: "#3b82f6", href: "/dashboard/tasks?status=IN_PROGRESS" },
    { label: "Done",        count: data.tasksDone,         color: "#22c55e", href: "/dashboard/tasks?status=DONE"        },
    { label: "Blocked",     count: data.tasksBlocked,      color: "#ef4444", href: "/dashboard/tasks?status=BLOCKED"     },
  ];

  return (
    <div className="space-y-6">
      {/* ── Stat cards ───────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Projects"
          value={data.totalProjects}
          Icon={FolderKanban}
          href="/dashboard/projects"
        />
        <StatCard
          label="Tasks Completed"
          value={data.tasksDone}
          sub={`of ${taskTotal} total`}
          Icon={CheckSquare}
          href="/dashboard/tasks"
        />
        <StatCard
          label="Active Employees"
          value={data.activeEmployees}
          sub={`of ${data.totalEmployees} total`}
          Icon={Users}
          href="/dashboard/employees"
        />
        <StatCard
          label="Blocked Tasks"
          value={data.tasksBlocked}
          Icon={AlertTriangle}
          href="/dashboard/tasks?status=BLOCKED"
          danger
        />
      </div>

      {/* ── Middle row: project health + task breakdown ───────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Project health — 2/3 width */}
        <div className="lg:col-span-2 bg-white border border-gray-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-gray-900">Project Health</h2>
            <Link
              href="/dashboard/projects"
              className="text-xs text-gray-400 hover:text-gray-600 transition"
            >
              View all →
            </Link>
          </div>

          {data.projectHealth.length === 0 ? (
            <p className="text-sm text-gray-400 py-6 text-center">
              No projects yet.
            </p>
          ) : (
            <div className="space-y-3">
              {data.projectHealth.map((p) => {
                const pct =
                  p.tasksTotal > 0
                    ? Math.round((p.tasksDone / p.tasksTotal) * 100)
                    : 0;
                const color = progressColor(pct);

                return (
                  <Link
                    key={p.id}
                    href={`/dashboard/tasks?projectId=${p.id}`}
                    className="block group"
                  >
                    <div className="flex items-center justify-between mb-1 gap-2">
                      <span className="text-sm font-medium text-gray-800 truncate group-hover:underline">
                        {p.name}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        {p.clientName && (
                          <span className="text-xs text-gray-400 hidden sm:block">
                            {p.clientName}
                          </span>
                        )}
                        <span
                          className="text-xs font-semibold tabular-nums"
                          style={{ color }}
                        >
                          {pct}%
                        </span>
                        <span className="text-xs text-gray-400 tabular-nums">
                          {p.tasksDone}/{p.tasksTotal}
                        </span>
                      </div>
                    </div>
                    <div className="bg-gray-100 rounded-full h-1.5 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${pct}%`, backgroundColor: color }}
                      />
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        {/* Task breakdown — 1/3 width */}
        <div className="bg-white border border-gray-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-gray-900 mb-4">Task Breakdown</h2>

          {taskTotal === 0 ? (
            <p className="text-sm text-gray-400 py-6 text-center">No tasks yet.</p>
          ) : (
            <div className="space-y-3">
              {taskBreakdown.map(({ label, count: c, color, href }) => {
                const pct = taskTotal > 0 ? Math.round((c / taskTotal) * 100) : 0;
                return (
                  <Link key={label} href={href} className="block group">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-medium text-gray-600 group-hover:underline">
                        {label}
                      </span>
                      <span className="text-xs font-semibold tabular-nums text-gray-700">
                        {c}
                      </span>
                    </div>
                    <div className="bg-gray-100 rounded-full h-1.5 overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${pct}%`, backgroundColor: color }}
                      />
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* ── Recent tasks ────────────────────────────────────────────────────── */}
      {data.recentTasks.length > 0 && (
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
            <h2 className="text-sm font-semibold text-gray-900">Recent Tasks</h2>
            <Link
              href="/dashboard/tasks"
              className="text-xs text-gray-400 hover:text-gray-600 transition"
            >
              View all →
            </Link>
          </div>

          <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100">
                {["TASK", "PROJECT", "STATUS", "PRIORITY", "DUE"].map((h) => (
                  <th
                    key={h}
                    className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {data.recentTasks.map((t) => (
                <tr key={t.id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-4 py-3 font-medium text-gray-900 max-w-[200px] truncate">
                    {t.title}
                  </td>
                  <td className="px-4 py-3 text-gray-500 max-w-[140px] truncate">
                    {t.projectName ?? "—"}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_STYLE[t.status as TaskStatus]}`}
                    >
                      {STATUS_LABEL[t.status as TaskStatus]}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${PRIORITY_STYLE[t.priority as TaskPriority]}`}
                    >
                      {t.priority}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-gray-500 whitespace-nowrap text-xs">
                    {formatDate(t.dueDate)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      )}
    </div>
  );
}
