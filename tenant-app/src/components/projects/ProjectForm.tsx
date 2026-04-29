"use client";

/**
 * src/components/projects/ProjectForm.tsx
 *
 * Modal form for creating or editing a project.
 * Fields: Name, Location, Budget (₹ Cr), Handover Date, Client Name,
 *         Description, Assigned PM (dropdown from tenant users).
 */

import { useState, useEffect, FormEvent } from "react";
import { X, Loader2 } from "lucide-react";
import { usersApi, templatesApi } from "@/lib/api";
import type { Project, ProjectFormData, TenantUserOption, Template } from "@/types";

interface ProjectFormProps {
  /** When provided, the form is in edit mode and pre-fills with this data. */
  project?: Project;
  onSubmit: (data: ProjectFormData) => Promise<void>;
  onClose: () => void;
}

const EMPTY: ProjectFormData = {
  name: "",
  location: "",
  budget: "",
  handoverDate: "",
  clientName: "",
  description: "",
  assignedPmId: "",
  templateId: "",
};

function projectToForm(p: Project): ProjectFormData {
  return {
    name: p.name,
    location: p.location ?? "",
    budget: p.budget ?? "",
    handoverDate: p.handoverDate ?? "",
    clientName: p.clientName ?? "",
    description: p.description ?? "",
    assignedPmId: p.assignedPmId ?? "",
  };
}

export default function ProjectForm({
  project,
  onSubmit,
  onClose,
}: ProjectFormProps) {
  const isEdit = !!project;
  const [form, setForm] = useState<ProjectFormData>(
    project ? projectToForm(project) : EMPTY
  );
  const [users, setUsers] = useState<TenantUserOption[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    usersApi.list().then((res) => {
      if (res.success) setUsers(res.data);
    });
    if (!isEdit) {
      templatesApi.list().then((res) => {
        if (res.success) setTemplates(res.data);
      });
    }
  }, [isEdit]);

  function set(field: keyof ProjectFormData, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) {
      setError("Project name is required.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onSubmit(form);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "An error occurred.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />

      {/* Modal */}
      <div className="relative bg-white rounded-2xl shadow-xl w-full max-w-2xl mx-4 max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 shrink-0">
          <h2 className="text-base font-semibold text-gray-900">
            {isEdit ? "Edit Project" : "Create Project"}
          </h2>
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

          {/* Row 1: Name + Client Name */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">
                Project Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => set("name", e.target.value)}
                required
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:border-transparent"
                placeholder="e.g. Acme HQ Renovation"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">
                Client Name
              </label>
              <input
                type="text"
                value={form.clientName}
                onChange={(e) => set("clientName", e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:border-transparent"
                placeholder="e.g. Acme Corp"
              />
            </div>
          </div>

          {/* Row 2: Location + Assigned PM */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">
                Location
              </label>
              <input
                type="text"
                value={form.location}
                onChange={(e) => set("location", e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:border-transparent"
                placeholder="e.g. Mumbai, Maharashtra"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">
                Assigned PM
              </label>
              <select
                value={form.assignedPmId}
                onChange={(e) => set("assignedPmId", e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:border-transparent bg-white"
              >
                <option value="">— Select PM —</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Row 3: Budget + Handover Date */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">
                Budget (₹ Cr)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.budget}
                onChange={(e) => set("budget", e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:border-transparent"
                placeholder="e.g. 2.50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">
                Handover Date
              </label>
              <input
                type="date"
                value={form.handoverDate}
                onChange={(e) => set("handoverDate", e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:border-transparent"
              />
            </div>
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
              placeholder="Project scope, objectives, or notes…"
            />
          </div>

          {/* Folder template — create mode only */}
          {!isEdit && (
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">
                Folder Template
              </label>
              <select
                value={form.templateId ?? ""}
                onChange={(e) => set("templateId", e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:border-transparent bg-white"
              >
                <option value="">— No template —</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                    {t.tenantId ? "" : " (Platform)"}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-gray-400">
                Applies a predefined folder structure to the project&apos;s document store.
              </p>
            </div>
          )}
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
            {isEdit ? "Save Changes" : "Create Project"}
          </button>
        </div>
      </div>
    </div>
  );
}
