"use client";

/**
 * src/components/tasks/TaskTable.tsx
 *
 * Table view for the Tasks page.
 * Columns: S.NO, TITLE, PROJECT, STATUS, PRIORITY, ASSIGNED TO, DUE DATE, ACTIONS
 *
 * Action buttons (Edit, Copy, Delete) are only shown when canManage = true.
 * Copy opens the create form pre-filled with the task's data.
 */

import { Pencil, Copy, Trash2 } from "lucide-react";
import type { Task, TaskStatus, TaskPriority } from "@/types";

interface TaskTableProps {
  tasks: Task[];
  canManage: boolean;
  onEdit: (task: Task) => void;
  onCopy: (task: Task) => void;
  onDelete: (task: Task) => void;
  offset: number;
}

const STATUS_STYLES: Record<TaskStatus, string> = {
  TODO: "bg-gray-100 text-gray-600",
  IN_PROGRESS: "bg-blue-50 text-blue-700",
  DONE: "bg-green-50 text-green-700",
  BLOCKED: "bg-red-50 text-red-600",
};

const STATUS_LABELS: Record<TaskStatus, string> = {
  TODO: "To Do",
  IN_PROGRESS: "In Progress",
  DONE: "Done",
  BLOCKED: "Blocked",
};

const PRIORITY_STYLES: Record<TaskPriority, string> = {
  LOW: "bg-gray-100 text-gray-500",
  MEDIUM: "bg-amber-50 text-amber-700",
  HIGH: "bg-red-50 text-red-600",
};

export default function TaskTable({
  tasks,
  canManage,
  onEdit,
  onCopy,
  onDelete,
  offset,
}: TaskTableProps) {
  if (tasks.length === 0) {
    return (
      <div className="bg-white border border-gray-200 rounded-xl flex items-center justify-center py-20">
        <p className="text-sm text-gray-400">No tasks found.</p>
      </div>
    );
  }

  return (
    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-gray-200 bg-gray-50">
            {[
              "S.NO",
              "TITLE",
              "PROJECT",
              "STATUS",
              "PRIORITY",
              "ASSIGNED TO",
              "DUE DATE",
              ...(canManage ? ["ACTIONS"] : []),
            ].map((h) => (
              <th
                key={h}
                className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {tasks.map((task, idx) => (
            <tr key={task.id} className="hover:bg-gray-50 transition-colors">
              {/* S.NO */}
              <td className="px-4 py-3 text-gray-500 tabular-nums">
                {offset + idx + 1}
              </td>

              {/* TITLE */}
              <td className="px-4 py-3 max-w-xs">
                <div className="font-medium text-gray-900 truncate">
                  {task.title}
                </div>
                {task.description && (
                  <div className="text-xs text-gray-400 truncate mt-0.5">
                    {task.description}
                  </div>
                )}
              </td>

              {/* PROJECT */}
              <td className="px-4 py-3">
                {task.projectName ? (
                  <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 max-w-[140px] truncate">
                    {task.projectName}
                  </span>
                ) : (
                  <span className="text-gray-400">—</span>
                )}
              </td>

              {/* STATUS */}
              <td className="px-4 py-3">
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    STATUS_STYLES[task.status] ?? "bg-gray-100 text-gray-600"
                  }`}
                >
                  {STATUS_LABELS[task.status] ?? task.status}
                </span>
              </td>

              {/* PRIORITY */}
              <td className="px-4 py-3">
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    PRIORITY_STYLES[task.priority] ?? "bg-gray-100 text-gray-500"
                  }`}
                >
                  {task.priority}
                </span>
              </td>

              {/* ASSIGNED TO */}
              <td className="px-4 py-3 text-gray-600 text-sm">
                {task.assignedToName ?? (
                  <span className="text-gray-400">Unassigned</span>
                )}
              </td>

              {/* DUE DATE */}
              <td className="px-4 py-3 text-gray-600 tabular-nums text-sm">
                {task.dueDate ? (
                  new Date(task.dueDate).toLocaleDateString("en-IN", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                  })
                ) : (
                  <span className="text-gray-400">—</span>
                )}
              </td>

              {/* ACTIONS */}
              {canManage && (
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => onEdit(task)}
                      className="p-1.5 rounded-lg text-gray-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                      title="Edit task"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => onCopy(task)}
                      className="p-1.5 rounded-lg text-gray-400 hover:text-purple-600 hover:bg-purple-50 transition-colors"
                      title="Copy task"
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => onDelete(task)}
                      className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                      title="Delete task"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
