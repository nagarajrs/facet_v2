"use client";

/**
 * src/app/dashboard/tasks/page.tsx
 *
 * Tasks — global view across all projects.
 *
 * Features:
 *   - Search by title or description (debounced)
 *   - Filter by project (pre-selected when navigating from a project row/card)
 *   - Filter by status, assignee, PM, and client name
 *   - Create task (admin or Project Manager only)
 *   - Edit task (admin or Project Manager only)
 *   - Copy task to another project (admin or Project Manager only)
 *   - Delete task with confirmation (admin or Project Manager only)
 *   - Pagination
 */

import { useState, useEffect, useCallback, useMemo, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Search, Plus, Loader2, Trash2 } from "lucide-react";
import { tasksApi, projectsApi, usersApi } from "@/lib/api";
import { getStoredUser } from "@/lib/auth";
import { canManageTasks } from "@/types";
import TaskTable from "@/components/tasks/TaskTable";
import TaskForm from "@/components/tasks/TaskForm";
import type { Task, TaskFormData, TaskStatus, Project } from "@/types";

const PAGE_SIZE = 20;

const STATUS_OPTIONS: { value: TaskStatus; label: string }[] = [
  { value: "TODO", label: "To Do" },
  { value: "IN_PROGRESS", label: "In Progress" },
  { value: "DONE", label: "Done" },
  { value: "BLOCKED", label: "Blocked" },
];

export default function TasksPage() {
  return (
    <Suspense fallback={null}>
      <TasksPageInner />
    </Suspense>
  );
}

function TasksPageInner() {
  const searchParams = useSearchParams();

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [projectFilter, setProjectFilter] = useState(searchParams.get("projectId") ?? "");
  const [statusFilter, setStatusFilter] = useState("");
  const [assignedToFilter, setAssignedToFilter] = useState("");
  const [pmFilter, setPmFilter] = useState("");
  const [clientFilter, setClientFilter] = useState("");
  const [page, setPage] = useState(1);

  const [tasks, setTasks] = useState<Task[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Projects for filter dropdowns (name, PM, client)
  const [projects, setProjects] = useState<Project[]>([]);
  // Users for the assignee filter dropdown
  const [users, setUsers] = useState<{ id: string; name: string }[]>([]);

  // Derive unique PM options from loaded projects
  const pmOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const p of projects) {
      if (p.assignedPmId && p.assignedPmName && !seen.has(p.assignedPmId)) {
        seen.set(p.assignedPmId, p.assignedPmName);
      }
    }
    return Array.from(seen.entries()).map(([id, name]) => ({ id, name }));
  }, [projects]);

  // Derive unique client names from loaded projects
  const clientOptions = useMemo(() => {
    const seen = new Set<string>();
    for (const p of projects) {
      if (p.clientName) seen.add(p.clientName);
    }
    return Array.from(seen).sort();
  }, [projects]);

  // Modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<Task | null>(null);
  const [copySource, setCopySource] = useState<Task | null>(null);

  // Delete confirm state
  const [deleteTarget, setDeleteTarget] = useState<Task | null>(null);
  const [deleting, setDeleting] = useState(false);

  const currentUser = useMemo(() => getStoredUser(), []);
  const canManage = canManageTasks(currentUser);

  // Debounce search
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  // Reset page when filters change
  useEffect(() => {
    setPage(1);
  }, [projectFilter, statusFilter, assignedToFilter, pmFilter, clientFilter]);

  // Load projects and users for filter dropdowns
  useEffect(() => {
    projectsApi.list({ limit: 100 }).then((res) => {
      if (res.success) setProjects(res.data.projects);
    });
    usersApi.list().then((res) => {
      if (res.success) setUsers(res.data);
    });
  }, []);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await tasksApi.list({
        projectId: projectFilter || undefined,
        status: statusFilter || undefined,
        search: debouncedSearch || undefined,
        assignedToId: assignedToFilter || undefined,
        pmId: pmFilter || undefined,
        clientName: clientFilter || undefined,
        page,
        limit: PAGE_SIZE,
      });
      if (res.success) {
        setTasks(res.data.tasks);
        setTotal(res.data.total);
      } else {
        setError(res.error.message);
      }
    } catch {
      setError("Failed to load tasks.");
    } finally {
      setLoading(false);
    }
  }, [projectFilter, statusFilter, debouncedSearch, assignedToFilter, pmFilter, clientFilter, page]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  // ── Handlers ─────────────────────────────────────────────────────────────

  function openCreate() {
    setEditTarget(null);
    setCopySource(null);
    setFormOpen(true);
  }

  function openEdit(task: Task) {
    setEditTarget(task);
    setCopySource(null);
    setFormOpen(true);
  }

  function openCopy(task: Task) {
    setEditTarget(null);
    setCopySource(task);
    setFormOpen(true);
  }

  function closeForm() {
    setFormOpen(false);
    setEditTarget(null);
    setCopySource(null);
  }

  async function handleFormSubmit(data: TaskFormData, isEdit: boolean) {
    if (isEdit && editTarget) {
      const res = await tasksApi.update(editTarget.id, data);
      if (!res.success) throw new Error(res.error.message);
    } else {
      const res = await tasksApi.create(data);
      if (!res.success) throw new Error(res.error.message);
    }
    closeForm();
    loadTasks();
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await tasksApi.delete(deleteTarget.id);
      if (!res.success) throw new Error(res.error.message);
      setDeleteTarget(null);
      const newTotal = total - 1;
      const maxPage = Math.max(1, Math.ceil(newTotal / PAGE_SIZE));
      if (page > maxPage) setPage(maxPage);
      else loadTasks();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to delete task.");
    } finally {
      setDeleting(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const offset = (page - 1) * PAGE_SIZE;

  const selectClass =
    "rounded-lg border border-gray-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:border-transparent";

  return (
    <>
      {/* Toolbar — row 1: search + create */}
      <div className="flex flex-wrap items-center gap-3 mb-3">
        {/* Search */}
        <div className="relative min-w-[200px] max-w-xs flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search tasks…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:border-transparent"
          />
        </div>

        {/* Count */}
        {!loading && (
          <span className="text-sm text-gray-500">
            {total} task{total !== 1 ? "s" : ""}
          </span>
        )}

        {/* Create button — admin or Project Manager only */}
        {canManage && (
          <button
            onClick={openCreate}
            className="ml-auto flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white transition"
            style={{ backgroundColor: "var(--color-primary)" }}
          >
            <Plus className="w-4 h-4" />
            Create Task
          </button>
        )}
      </div>

      {/* Toolbar — row 2: filters */}
      <div className="flex flex-wrap items-center gap-3 mb-5">
        {/* Project filter */}
        <select
          value={projectFilter}
          onChange={(e) => setProjectFilter(e.target.value)}
          className={selectClass}
        >
          <option value="">All Projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>

        {/* Status filter */}
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className={selectClass}
        >
          <option value="">All Statuses</option>
          {STATUS_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>

        {/* Assignee filter */}
        <select
          value={assignedToFilter}
          onChange={(e) => setAssignedToFilter(e.target.value)}
          className={selectClass}
        >
          <option value="">All Assignees</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>

        {/* PM filter */}
        {pmOptions.length > 0 && (
          <select
            value={pmFilter}
            onChange={(e) => setPmFilter(e.target.value)}
            className={selectClass}
          >
            <option value="">All PMs</option>
            {pmOptions.map((pm) => (
              <option key={pm.id} value={pm.id}>
                {pm.name}
              </option>
            ))}
          </select>
        )}

        {/* Client filter */}
        {clientOptions.length > 0 && (
          <select
            value={clientFilter}
            onChange={(e) => setClientFilter(e.target.value)}
            className={selectClass}
          >
            <option value="">All Clients</option>
            {clientOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Error */}
      {error && (
        <div className="mb-4 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Loading */}
      {loading && (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
        </div>
      )}

      {/* Table */}
      {!loading && (
        <TaskTable
          tasks={tasks}
          canManage={canManage}
          onEdit={openEdit}
          onCopy={openCopy}
          onDelete={(t) => setDeleteTarget(t)}
          offset={offset}
        />
      )}

      {/* Pagination */}
      {!loading && total > PAGE_SIZE && (
        <div className="flex items-center justify-between mt-5">
          <p className="text-sm text-gray-500">
            Showing {offset + 1}–{Math.min(offset + PAGE_SIZE, total)} of {total} tasks
          </p>
          <div className="flex gap-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1}
              className="px-3 py-1.5 text-sm rounded-lg border border-gray-300 text-gray-700 disabled:opacity-40 hover:bg-gray-50 transition"
            >
              Previous
            </button>
            <span className="px-3 py-1.5 text-sm text-gray-600">
              {page} / {totalPages}
            </span>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
              className="px-3 py-1.5 text-sm rounded-lg border border-gray-300 text-gray-700 disabled:opacity-40 hover:bg-gray-50 transition"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Create / Edit / Copy modal */}
      {formOpen && (editTarget || copySource || canManage) && (
        <TaskForm
          task={editTarget ?? undefined}
          copyFrom={copySource ?? undefined}
          onSubmit={handleFormSubmit}
          onClose={closeForm}
        />
      )}

      {/* Delete confirmation modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div
            className="absolute inset-0 bg-black/40"
            onClick={() => setDeleteTarget(null)}
          />
          <div className="relative bg-white rounded-2xl shadow-xl px-8 py-6 w-full max-w-sm mx-4">
            <div className="mb-1 flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-red-100 flex items-center justify-center">
                <Trash2 className="w-4 h-4 text-red-600" />
              </div>
              <h2 className="text-base font-semibold text-gray-900">
                Delete Task
              </h2>
            </div>
            <p className="text-sm text-gray-500 mb-5 ml-12">
              Are you sure you want to delete{" "}
              <span className="font-medium text-gray-700">
                {deleteTarget.title}
              </span>
              ? This action cannot be undone.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setDeleteTarget(null)}
                className="flex-1 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition"
              >
                Cancel
              </button>
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="flex-1 flex items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 transition disabled:opacity-60"
              >
                {deleting && <Loader2 className="w-4 h-4 animate-spin" />}
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
