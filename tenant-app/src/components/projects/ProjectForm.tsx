"use client";

/**
 * src/components/projects/ProjectForm.tsx
 *
 * Modal form for creating or editing a project.
 * Create mode also shows a Folder Template selector and applies it after creation.
 */

import { useState, useEffect, FormEvent } from "react";
import { X, Loader2 } from "lucide-react";
import { usersApi, templatesApi } from "@/lib/api";
import type { Project, ProjectFormData, TenantUserOption, Template } from "@/types";

interface ProjectFormProps {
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
  assignedSaId: "",
  assignedFmId: "",
  consultantId: "",
  consultantEmail: "",
  clientEmail: "",
  clientMobile: "",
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
    assignedSaId: p.assignedSaId ?? "",
    assignedFmId: p.assignedFmId ?? "",
    consultantId: p.consultantId ?? "",
    consultantEmail: p.consultantEmail ?? "",
    clientEmail: p.clientEmail ?? "",
    clientMobile: p.clientMobile ?? "",
  };
}

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div>
      <label className="block text-xs font-medium text-gray-700 mb-1">{label}</label>
      {children}
      {hint && <p className="mt-1 text-xs text-gray-400">{hint}</p>}
    </div>
  );
}

function TextInput({ value, onChange, placeholder, type = "text" }: {
  value: string; onChange: (v: string) => void; placeholder?: string; type?: string;
}) {
  return (
    <input
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:border-transparent"
      placeholder={placeholder}
    />
  );
}

function UserSelect({ value, onChange, users, placeholder }: {
  value: string; onChange: (v: string) => void; users: TenantUserOption[]; placeholder: string;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:border-transparent bg-white"
    >
      <option value="">{placeholder}</option>
      {users.map((u) => (
        <option key={u.id} value={u.id}>{u.name} ({u.email})</option>
      ))}
    </select>
  );
}

export default function ProjectForm({ project, onSubmit, onClose }: ProjectFormProps) {
  const isEdit = !!project;
  const [form, setForm] = useState<ProjectFormData>(project ? projectToForm(project) : EMPTY);
  const [users, setUsers] = useState<TenantUserOption[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    usersApi.list().then((res) => { if (res.success) setUsers(res.data); });
    if (!isEdit) {
      templatesApi.list().then((res) => { if (res.success) setTemplates(res.data); });
    }
  }, [isEdit]);

  function set(field: keyof ProjectFormData, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) { setError("Project name is required."); return; }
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
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />

      <div className="relative bg-white rounded-2xl shadow-xl w-full max-w-2xl mx-4 max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 shrink-0">
          <h2 className="text-base font-semibold text-gray-900">
            {isEdit ? "Edit Project" : "Create Project"}
          </h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {error && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <Field label="Project Name *">
              <TextInput value={form.name} onChange={(v) => set("name", v)} placeholder="e.g. Acme HQ Renovation" />
            </Field>
            <Field label="Client Name">
              <TextInput value={form.clientName} onChange={(v) => set("clientName", v)} placeholder="e.g. Acme Corp" />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Location">
              <TextInput value={form.location} onChange={(v) => set("location", v)} placeholder="e.g. Mumbai, Maharashtra" />
            </Field>
            <Field label="Assigned PM">
              <UserSelect value={form.assignedPmId} onChange={(v) => set("assignedPmId", v)} users={users} placeholder="— Select PM —" />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Budget (₹ Cr)">
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.budget}
                onChange={(e) => set("budget", e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:border-transparent"
                placeholder="e.g. 2.50"
              />
            </Field>
            <Field label="Handover Date">
              <input
                type="date"
                value={form.handoverDate}
                onChange={(e) => set("handoverDate", e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:border-transparent"
              />
            </Field>
          </div>

          {/* Approval team */}
          <div className="border-t border-gray-100 pt-4">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Approval Team</p>

            <div className="grid grid-cols-2 gap-4">
              <Field label="Senior Architect" hint="Approves DESIGN documents after PM.">
                <UserSelect value={form.assignedSaId} onChange={(v) => set("assignedSaId", v)} users={users} placeholder="— Select SA —" />
              </Field>
              <Field label="Finance Manager" hint="Approves FINANCE documents after PM.">
                <UserSelect value={form.assignedFmId} onChange={(v) => set("assignedFmId", v)} users={users} placeholder="— Select FM —" />
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-4 mt-4">
              <Field label="Consultant (internal user)" hint="Has a system account — can approve via portal or link.">
                <UserSelect value={form.consultantId} onChange={(v) => set("consultantId", v)} users={users} placeholder="— Select consultant —" />
              </Field>
              <Field label="Consultant email (external)" hint="No system account — receives a magic link only.">
                <TextInput
                  type="email"
                  value={form.consultantEmail}
                  onChange={(v) => set("consultantEmail", v)}
                  placeholder="consultant@firm.com"
                />
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-4 mt-4">
              <Field label="Client email" hint="Receives magic link for final DESIGN approval.">
                <TextInput
                  type="email"
                  value={form.clientEmail}
                  onChange={(v) => set("clientEmail", v)}
                  placeholder="client@company.com"
                />
              </Field>
              <Field label="Client mobile" hint="E.164 format (e.g. +919876543210). Receives SMS link.">
                <TextInput
                  value={form.clientMobile}
                  onChange={(v) => set("clientMobile", v)}
                  placeholder="+919876543210"
                />
              </Field>
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Description</label>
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
            <Field
              label="Folder Template"
              hint="Applies a predefined folder structure to the project's document store."
            >
              <select
                value={form.templateId ?? ""}
                onChange={(e) => set("templateId", e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:border-transparent bg-white"
              >
                <option value="">— No template —</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}{t.tenantId ? "" : " (Platform)"}
                  </option>
                ))}
              </select>
            </Field>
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
