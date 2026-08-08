"use client";

/**
 * src/components/projects/BudgetAccessModal.tsx
 *
 * Lets a project's PM (or a tenant admin) pick which other users may view
 * this project's budget. The PM and admins always have access regardless
 * of this list, so they're excluded from the picker.
 */

import { useState, useEffect } from "react";
import { X, Loader2 } from "lucide-react";
import { usersApi, projectsApi } from "@/lib/api";
import type { Project, TenantUserOption } from "@/types";

export default function BudgetAccessModal({
  project,
  onClose,
  onSaved,
}: {
  project: Project;
  onClose: () => void;
  onSaved: (p: Project) => void;
}) {
  const [users, setUsers] = useState<TenantUserOption[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set(project.budgetViewerIds));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    usersApi.list().then((res) => {
      if (res.success) setUsers(res.data);
    });
  }, []);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    const res = await projectsApi.setBudgetAccess(project.id, [...selected]);
    if (res.success) {
      onSaved(res.data);
    } else {
      setError(res.error.message);
    }
    setSaving(false);
  }

  const pickable = users.filter((u) => u.id !== project.assignedPmId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-xl w-full max-w-md mx-4 max-h-[80vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 shrink-0">
          <h2 className="text-base font-semibold text-gray-900">Budget Access</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          <p className="text-xs text-gray-500 mb-3">
            The project&apos;s PM and tenant admins can always see the budget.
            Select anyone else who should be able to view it.
          </p>

          {error && (
            <div className="mb-3 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          {pickable.length === 0 && (
            <p className="text-sm text-gray-400 py-4 text-center">No other users to grant access to.</p>
          )}

          <div className="space-y-1">
            {pickable.map((u) => (
              <label key={u.id} className="flex items-center gap-2.5 py-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selected.has(u.id)}
                  onChange={() => toggle(u.id)}
                  className="rounded border-gray-300"
                />
                <span className="text-sm text-gray-700">{u.name}</span>
                <span className="text-xs text-gray-400 truncate">{u.email}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-200 shrink-0">
          <button
            onClick={onClose}
            className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white transition disabled:opacity-60"
            style={{ backgroundColor: "var(--color-primary)" }}
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
