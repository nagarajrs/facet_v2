/**
 * src/components/roles/AddRoleModal.tsx
 *
 * Modal dialog for creating a new custom role.
 * Submits to POST /api/roles and calls `onSuccess` to trigger a list refresh.
 *
 * System roles (isSystem = true) cannot be created via this form —
 * they are seeded by the database seeder.
 */

"use client";

import { useState, FormEvent } from "react";
import api from "@/lib/api";
import { ApiSuccess, Role, CreateRolePayload } from "@/types";

/**
 * Props for AddRoleModal.
 */
interface AddRoleModalProps {
  /** Called after a role is successfully created — triggers list refresh. */
  onSuccess: () => void;
  /** Called when the user closes the modal without creating a role. */
  onClose: () => void;
}

/**
 * AddRoleModal component.
 *
 * Simple two-field form (name + description) for creating custom roles.
 * Displays backend validation errors inline.
 *
 * @param onSuccess - Callback invoked after successful role creation.
 * @param onClose   - Callback invoked when the modal is dismissed.
 */
export default function AddRoleModal({ onSuccess, onClose }: AddRoleModalProps) {
  /** Role display name — must be unique. */
  const [name, setName] = useState("");

  /** Optional description explaining what this role permits. */
  const [description, setDescription] = useState("");

  /** API error message shown below the form. */
  const [error, setError] = useState<string | null>(null);

  /** True while the API request is in flight. */
  const [loading, setLoading] = useState(false);

  /**
   * Handles form submission.
   * Builds the CreateRolePayload and posts to POST /api/roles.
   *
   * @param e - React form submit event.
   */
  async function handleSubmit(e: FormEvent<HTMLFormElement>): Promise<void> {
    e.preventDefault();
    setError(null);
    setLoading(true);

    /** Payload sent to the backend — description omitted when empty. */
    const payload: CreateRolePayload = {
      name,
      ...(description.trim() && { description: description.trim() }),
    };

    try {
      await api.post<ApiSuccess<Role>>("/roles", payload);
      onSuccess();
    } catch (err: unknown) {
      const axiosErr = err as { response?: { data?: { error?: { message?: string } } } };
      setError(
        axiosErr.response?.data?.error?.message ?? "Failed to create role."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    /* Overlay backdrop */
    <div
      className="fixed inset-0 bg-black/50 z-40 flex items-center justify-center p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      {/* Modal panel */}
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md z-50 max-h-[90vh] overflow-y-auto">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
          <h2 className="text-lg font-semibold text-gray-900">Add Custom Role</h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition"
            aria-label="Close modal"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">

          {/* Role Name */}
          <div>
            <label htmlFor="r-name" className="block text-sm font-medium text-gray-700 mb-1">
              Role Name <span className="text-red-500">*</span>
            </label>
            <input
              id="r-name"
              type="text"
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Site Supervisor"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                         focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
            />
          </div>

          {/* Description */}
          <div>
            <label htmlFor="r-desc" className="block text-sm font-medium text-gray-700 mb-1">
              Description <span className="text-gray-400 font-normal">(optional)</span>
            </label>
            <textarea
              id="r-desc"
              rows={3}
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What does this role allow the user to do?"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                         focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent resize-none"
            />
          </div>

          {/* Error */}
          {error && (
            <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">
              {error}
            </p>
          )}

          {/* Actions */}
          <div className="flex justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300
                         rounded-lg hover:bg-gray-50 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || !name.trim()}
              className="px-4 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg
                         hover:bg-brand-600 transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? "Creating…" : "Create Role"}
            </button>
          </div>

        </form>
      </div>
    </div>
  );
}
