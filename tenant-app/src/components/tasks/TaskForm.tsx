"use client";

/**
 * src/components/tasks/TaskForm.tsx
 *
 * Modal form for creating, editing, or copying a task.
 *
 * Modes:
 *   - Create:  no `task` or `copyFrom` props — empty form.
 *   - Edit:    `task` prop — pre-fills all fields, submits PUT.
 *   - Copy:    `copyFrom` prop — pre-fills all fields except project,
 *              submits POST (creates a new task).
 *
 * The project dropdown and assignee dropdown are loaded from the API on mount.
 */

import { useState, useEffect, FormEvent } from "react";
import { X, Loader2 } from "lucide-react";
import { projectsApi, usersApi } from "@/lib/api";
import type { Task, TaskFormData, TaskStatus, TaskPriority } from "@/types";

interface TaskFormProps {
  /** Present in edit mode — pre-fills and targets this task's ID on submit. */
  task?: Task;
  /** Present in copy mode — pre-fills fields; submits as a new task. */
  copyFrom?: Task;
  /** Called with the validated form data. Should throw on API error. */
  onSubmit: (data: TaskFormData, isEdit: boolean) => Promise<void>;
  onClose: () => void;
}

const EMPTY: TaskFormData = {
  projectId: "",
  title: "",
  description: "",
  status: "TODO",
  priority: "MEDIUM",
  assignedToId: "",
  dueDate: "",
};

const STATUS_OPTIONS: { value: TaskStatus; label: string }[] = [
  { value: "TODO", label: "To Do" },
  { value: "IN_PROGRESS", label: "In Progress" },
  { value: "DONE", label: "Done" },
  { value: "BLOCKED", label: "Blocked" },
];

const PRIORITY_OPTIONS: { value: TaskPriority; label: string }[] = [
  { value: "LOW", label: "Low" },
  { value: "MEDIUM", label: "Medium" },
  { value: "HIGH", label: "High" },
];

function taskToForm(t: Task): TaskFormData {
  return {
    projectId: t.projectId,
    title: t.title,
    description: t.description ?? "",
    status: t.status,
    priority: t.priority,
    assignedToId: t.assignedToId ?? "",
    dueDate: t.dueDate ?? "",
  };
}

export default function TaskForm({
  task,
  copyFrom,
  onSubmit,
  onClose,
}: TaskFormProps) {
  const isEdit = !!task;
  const isCopy = !task && !!copyFrom;

  const initialData = task
    ? taskToForm(task)
    : copyFrom
    ? { ...taskToForm(copyFrom), projectId: "" } // clear project so user picks target
    : EMPTY;

  const [form, setForm] = useState<TaskFormData>(initialData);
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  const [users, setUsers] = useState<{ id: string; name: string }[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      projectsApi.list({ limit: 100 }),
      usersApi.list(),
    ]).then(([projRes, userRes]) => {
      if (projRes.success) setProjects(projRes.data.projects);
      if (userRes.success) setUsers(userRes.data);
    });
  }, []);

  function set<K extends keyof TaskFormData>(field: K, value: TaskFormData[K]) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();

    if (!form.projectId) {
      setError("Please select a project.");
      return;
    }
    if (!form.title.trim()) {
      setError("Task title is required.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await onSubmit(form, isEdit);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "An error occurred.");
    } finally {
      setSubmitting(false);
    }
  }

  const title = isEdit ? "Edit Task" : isCopy ? "Copy Task" : "Create Task";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />

      <div className="relative bg-white rounded-2xl shadow-xl w-full max-w-lg mx-4 max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 shrink-0">
          <h2 className="text-base font-semibold text-gray-900">{title}</h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto px-6 py-5 space-y-4"
        >
          {error && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          {/* Project */}
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              Project <span className="text-red-500">*</span>
            </label>
            <select
              value={form.projectId}
              onChange={(e) => set("projectId", e.target.value)}
              required
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:border-transparent bg-white"
            >
              <option value="">— Select a project —</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          {/* Title */}
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              Title <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={form.title}
              onChange={(e) => set("title", e.target.value)}
              required
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:border-transparent"
              placeholder="e.g. Prepare structural drawings"
            />
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              Description
            </label>
            <textarea
              value={form.description}
              onChange={(e) => set("description", e.target.value)}
              rows={3}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:border-transparent resize-none"
              placeholder="Optional details about the task…"
            />
          </div>

          {/* Status + Priority — side by side */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">
                Status
              </label>
              <select
                value={form.status}
                onChange={(e) => set("status", e.target.value as TaskStatus)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:border-transparent bg-white"
              >
                {STATUS_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">
                Priority
              </label>
              <select
                value={form.priority}
                onChange={(e) => set("priority", e.target.value as TaskPriority)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:border-transparent bg-white"
              >
                {PRIORITY_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Assigned To */}
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              Assigned To
            </label>
            <select
              value={form.assignedToId}
              onChange={(e) => set("assignedToId", e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:border-transparent bg-white"
            >
              <option value="">— Unassigned —</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>

          {/* Due Date */}
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              Due Date
            </label>
            <input
              type="date"
              value={form.dueDate}
              onChange={(e) => set("dueDate", e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:border-transparent"
            />
          </div>
        </form>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-200 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition"
          >
            Cancel
          </button>
          <button
            type="submit"
            onClick={handleSubmit}
            disabled={submitting}
            className="flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white transition disabled:opacity-60"
            style={{ backgroundColor: "var(--color-primary)" }}
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            {isEdit ? "Save Changes" : isCopy ? "Create Copy" : "Create Task"}
          </button>
        </div>
      </div>
    </div>
  );
}
