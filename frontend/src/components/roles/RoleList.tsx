/**
 * src/components/roles/RoleList.tsx
 *
 * Table displaying all roles — both system roles (seeded by Xovo Systems)
 * and custom roles created by admins.
 *
 * System roles display a "System" badge and cannot be deleted.
 * Custom roles display a "Delete" action.
 */

"use client";

import { useState } from "react";
import api from "@/lib/api";
import { Role } from "@/types";

/**
 * Props for RoleList.
 */
interface RoleListProps {
  /** Array of role records to display. */
  roles: Role[];
  /** Called after any mutating action to refresh the list. */
  onRefresh: () => void;
}

/**
 * RoleList component.
 *
 * Renders a table of roles. System roles are marked and protected from deletion.
 * Custom roles can be deleted after a confirm prompt.
 *
 * @param roles     - Array of role records to display.
 * @param onRefresh - Callback to reload the role list after mutations.
 */
export default function RoleList({ roles, onRefresh }: RoleListProps) {
  /**
   * ID of the role currently being deleted (in-flight API call).
   * Used to show per-row loading state without blocking the table.
   */
  const [deletingId, setDeletingId] = useState<string | null>(null);

  /**
   * Permanently deletes a custom role after a confirmation prompt.
   *
   * @param id   - The role's CUID.
   * @param name - The role's display name (shown in the confirm dialog).
   */
  async function handleDelete(id: string, name: string): Promise<void> {
    if (!window.confirm(`Delete role "${name}"? This cannot be undone.`)) return;

    setDeletingId(id);
    try {
      await api.delete(`/roles/${id}`);
      onRefresh();
    } catch {
      alert("Failed to delete role. Please try again.");
    } finally {
      setDeletingId(null);
    }
  }

  if (roles.length === 0) {
    return (
      <div className="text-center py-12 text-gray-400 text-sm">
        No roles found.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-gray-200 shadow-sm">
      <table className="min-w-full divide-y divide-gray-200 bg-white">

        {/* Table header */}
        <thead className="bg-surface-50">
          <tr>
            {["Role", "Description", "Type", "Actions"].map((col) => (
              <th
                key={col}
                className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider"
              >
                {col}
              </th>
            ))}
          </tr>
        </thead>

        {/* Table body */}
        <tbody className="divide-y divide-gray-100">
          {roles.map((role) => {
            /** Whether this row is awaiting an in-flight delete request. */
            const isDeleting = deletingId === role.id;

            return (
              <tr
                key={role.id}
                className={isDeleting ? "opacity-50" : "hover:bg-surface-50"}
              >

                {/* ── Role name ────────────────────────────────────────── */}
                <td className="px-5 py-4">
                  <p className="font-medium text-gray-900 text-sm">{role.name}</p>
                </td>

                {/* ── Description ──────────────────────────────────────── */}
                <td className="px-5 py-4 text-sm text-gray-500 max-w-xs">
                  {role.description ?? (
                    <span className="text-gray-300 italic">No description</span>
                  )}
                </td>

                {/* ── Type badge ───────────────────────────────────────── */}
                <td className="px-5 py-4">
                  {role.isSystem ? (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs
                                     font-medium bg-purple-100 text-purple-700">
                      System
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs
                                     font-medium bg-gray-100 text-gray-600">
                      Custom
                    </span>
                  )}
                </td>

                {/* ── Actions ──────────────────────────────────────────── */}
                <td className="px-5 py-4">
                  {role.isSystem ? (
                    /* System roles cannot be deleted */
                    <span className="text-xs text-gray-300 italic">Protected</span>
                  ) : (
                    <button
                      onClick={() => handleDelete(role.id, role.name)}
                      disabled={isDeleting}
                      className="text-xs text-red-500 hover:text-red-700 font-medium transition
                                 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      Delete
                    </button>
                  )}
                </td>

              </tr>
            );
          })}
        </tbody>

      </table>
    </div>
  );
}
