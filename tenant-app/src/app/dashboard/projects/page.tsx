"use client";

/**
 * src/app/dashboard/projects/page.tsx
 *
 * Projects list page — the primary module in Phase 1.
 *
 * Features:
 *   - Table / card view toggle
 *   - Search bar (debounced)
 *   - Pagination
 *   - Create project (modal form)
 *   - Edit project (modal form, pre-filled)
 *   - Delete project (inline confirm)
 */

import { useState, useEffect, useCallback, useMemo } from "react";
import { LayoutList, LayoutGrid, Search, Plus, Loader2, Trash2 } from "lucide-react";
import { projectsApi, documentsApi } from "@/lib/api";
import { getStoredUser } from "@/lib/auth";
import { canCreateProjects } from "@/types";
import ProjectTable from "@/components/projects/ProjectTable";
import ProjectCard, { AddProjectCard } from "@/components/projects/ProjectCard";
import ProjectForm from "@/components/projects/ProjectForm";
import BudgetAccessModal from "@/components/projects/BudgetAccessModal";
import type { Project, ProjectFormData } from "@/types";

const PAGE_SIZE = 20;

type ViewMode = "table" | "card";

export default function ProjectsPage() {
  const [view, setView] = useState<ViewMode>("table");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);

  const [projects, setProjects] = useState<Project[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<Project | null>(null);

  // Delete confirm state
  const [deleteTarget, setDeleteTarget] = useState<Project | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Budget access modal state
  const [budgetAccessTarget, setBudgetAccessTarget] = useState<Project | null>(null);

  const canCreate = useMemo(() => canCreateProjects(getStoredUser()), []);

  // Debounce search input (300ms)
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const loadProjects = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await projectsApi.list({
        page,
        limit: PAGE_SIZE,
        search: debouncedSearch || undefined,
      });
      if (res.success) {
        setProjects(res.data.projects);
        setTotal(res.data.total);
      } else {
        setError(res.error.message);
      }
    } catch {
      setError("Failed to load projects.");
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch]);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  // ── Handlers ─────────────────────────────────────────────────────────────

  function openCreate() {
    setEditTarget(null);
    setFormOpen(true);
  }

  function openEdit(project: Project) {
    setEditTarget(project);
    setFormOpen(true);
  }

  async function handleFormSubmit(data: ProjectFormData) {
    if (editTarget) {
      const res = await projectsApi.update(editTarget.id, data);
      if (!res.success) throw new Error(res.error.message);
    } else {
      const res = await projectsApi.create(data);
      if (!res.success) throw new Error(res.error.message);
      if (data.templateId) {
        await documentsApi.applyTemplate(res.data.id, data.templateId);
      }
    }
    setFormOpen(false);
    setEditTarget(null);
    loadProjects();
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await projectsApi.delete(deleteTarget.id);
      if (!res.success) throw new Error(res.error.message);
      setDeleteTarget(null);
      // Stay on current page if still valid, else go back
      const newTotal = total - 1;
      const maxPage = Math.max(1, Math.ceil(newTotal / PAGE_SIZE));
      if (page > maxPage) setPage(maxPage);
      else loadProjects();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to delete project.");
    } finally {
      setDeleting(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const offset = (page - 1) * PAGE_SIZE;

  return (
    <>
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3 mb-5">
        {/* Search */}
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search projects…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:border-transparent"
          />
        </div>

        <div className="flex items-center gap-2 ml-auto">
          {/* View toggle */}
          <div className="flex bg-gray-100 rounded-lg p-0.5">
            <button
              onClick={() => setView("table")}
              className={`p-1.5 rounded-md transition-colors ${
                view === "table"
                  ? "bg-white shadow-sm text-gray-800"
                  : "text-gray-400 hover:text-gray-600"
              }`}
              title="Table view"
            >
              <LayoutList className="w-4 h-4" />
            </button>
            <button
              onClick={() => setView("card")}
              className={`p-1.5 rounded-md transition-colors ${
                view === "card"
                  ? "bg-white shadow-sm text-gray-800"
                  : "text-gray-400 hover:text-gray-600"
              }`}
              title="Card view"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
          </div>

          {/* Create button — admin only */}
          {canCreate && (
            <button
              onClick={openCreate}
              className="flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white transition"
              style={{ backgroundColor: "var(--color-primary)" }}
            >
              <Plus className="w-4 h-4" />
              Create Project
            </button>
          )}
        </div>
      </div>

      {/* Error state */}
      {error && (
        <div className="mb-4 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Loading skeleton */}
      {loading && (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
        </div>
      )}

      {/* Table view */}
      {!loading && view === "table" && (
        <ProjectTable
          projects={projects}
          onEdit={openEdit}
          onDelete={(p) => setDeleteTarget(p)}
          onManageBudgetAccess={(p) => setBudgetAccessTarget(p)}
          offset={offset}
        />
      )}

      {/* Card view */}
      {!loading && view === "card" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {projects.map((p) => (
            <ProjectCard
              key={p.id}
              project={p}
              onEdit={openEdit}
              onDelete={(proj) => setDeleteTarget(proj)}
              onManageBudgetAccess={(proj) => setBudgetAccessTarget(proj)}
            />
          ))}
          {canCreate && <AddProjectCard onClick={openCreate} />}
        </div>
      )}

      {/* Pagination */}
      {!loading && total > PAGE_SIZE && (
        <div className="flex items-center justify-between mt-5">
          <p className="text-sm text-gray-500">
            Showing {offset + 1}–{Math.min(offset + PAGE_SIZE, total)} of{" "}
            {total} projects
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

      {/* Create / Edit form modal — canCreate enforced for new projects; edit is admin-only on backend */}
      {formOpen && (editTarget || canCreate) && (
        <ProjectForm
          project={editTarget ?? undefined}
          onSubmit={handleFormSubmit}
          onClose={() => {
            setFormOpen(false);
            setEditTarget(null);
          }}
        />
      )}

      {/* Budget access modal */}
      {budgetAccessTarget && (
        <BudgetAccessModal
          project={budgetAccessTarget}
          onClose={() => setBudgetAccessTarget(null)}
          onSaved={() => {
            setBudgetAccessTarget(null);
            loadProjects();
          }}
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
                Delete Project
              </h2>
            </div>
            <p className="text-sm text-gray-500 mb-5 ml-12">
              Are you sure you want to delete{" "}
              <span className="font-medium text-gray-700">
                {deleteTarget.name}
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
