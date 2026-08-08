/**
 * src/components/tenants/ConfirmDeletionModal.tsx
 *
 * Type-the-slug-to-confirm modal (GitHub-repo-delete style) backing the two
 * guarded, irreversible-adjacent tenant actions:
 *   - "request-deletion": SUSPENDED → PENDING_DELETION (starts the 30-day grace period)
 *   - "purge": executes the actual purge → DELETED (only once readyToPurge)
 *
 * The GDPR fast lane (skipGracePeriod) is deliberately NOT exposed here —
 * it stays reachable only via a direct API call, not a routine console button.
 */

"use client";

import { useState } from "react";
import api from "@/lib/api";
import { Tenant } from "@/types";

interface ConfirmDeletionModalProps {
  tenant: Tenant;
  action: "request-deletion" | "purge";
  onClose: () => void;
  onSuccess: () => void;
}

const COPY = {
  "request-deletion": {
    title: "Schedule tenant for deletion",
    body: "This starts a 30-day grace period. The tenant's admin(s) will be notified at day 1, 15, and 25. Logins stay blocked the whole time (already the case while suspended), and you can cancel the deletion at any point before it completes.",
    confirmLabel: "Schedule Deletion",
    confirmClass: "bg-amber-600 hover:bg-amber-700",
    endpoint: (id: string) => `/tenants/${id}/request-deletion`,
  },
  purge: {
    title: "Permanently purge tenant data",
    body: "This drops all of this tenant's project data and files and cannot be undone. The tenant record itself is kept as a historical record, but everything else — their Postgres schema and all S3 files — is deleted immediately.",
    confirmLabel: "Purge Permanently",
    confirmClass: "bg-red-600 hover:bg-red-700",
    endpoint: (id: string) => `/tenants/${id}/purge`,
  },
} as const;

export default function ConfirmDeletionModal({ tenant, action, onClose, onSuccess }: ConfirmDeletionModalProps) {
  const [typedSlug, setTypedSlug] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const copy = COPY[action];
  const canSubmit = typedSlug.trim() === tenant.slug;

  async function handleConfirm() {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.post(copy.endpoint(tenant.id), { slug: typedSlug.trim() });
      onSuccess();
    } catch (err) {
      const message =
        (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message
          ?? "Something went wrong. Please try again.";
      setError(message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden="true" />

      <div className="relative bg-white rounded-2xl shadow-xl w-full max-w-md mx-4 p-6 max-h-[90vh] overflow-y-auto">
        <h2 className="text-base font-semibold text-gray-900 mb-2">{copy.title}</h2>
        <p className="text-sm text-gray-500 mb-4">{copy.body}</p>

        {error && (
          <div className="mb-4 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <label className="block text-xs font-medium text-gray-700 mb-1">
          Type <span className="font-mono font-semibold text-gray-900">{tenant.slug}</span> to confirm
        </label>
        <input
          type="text"
          value={typedSlug}
          onChange={(e) => setTypedSlug(e.target.value)}
          placeholder={tenant.slug}
          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent"
          autoFocus
        />

        <div className="flex items-center justify-end gap-3 mt-6">
          <button
            onClick={onClose}
            disabled={submitting}
            className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            onClick={handleConfirm}
            disabled={!canSubmit || submitting}
            className={`rounded-lg px-4 py-2 text-sm font-semibold text-white transition disabled:opacity-40 ${copy.confirmClass}`}
          >
            {submitting ? "Working…" : copy.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
