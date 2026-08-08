"use client";

/**
 * src/components/roles/RoleList.tsx
 *
 * Table displaying every role visible to this tenant — system roles (seeded
 * by Xovo Systems, shown read-only) and the tenant's own custom roles
 * (editable/deletable by admins only).
 */

import { useState } from "react";
import { rolesApi } from "@/lib/api";
import type { TenantRole } from "@/types";

interface RoleListProps {
  roles: TenantRole[];
  /** True if the current user may delete this tenant's own custom roles (admin only). */
  canManage: boolean;
  onRefresh: () => void;
}

export default function RoleList({ roles, canManage, onRefresh }: RoleListProps) {
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function handleDelete(id: string, name: string): Promise<void> {
    if (!window.confirm(`Delete role "${name}"? This cannot be undone.`)) return;

    setDeletingId(id);
    try {
      const res = await rolesApi.remove(id);
      if (res.success) {
        onRefresh();
      } else {
        alert(res.error.message);
      }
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
        <thead className="bg-gray-50">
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

        <tbody className="divide-y divide-gray-100">
          {roles.map((role) => {
            const isDeleting = deletingId === role.id;

            return (
              <tr key={role.id} className={isDeleting ? "opacity-50" : "hover:bg-gray-50"}>
                <td className="px-5 py-4">
                  <p className="font-medium text-gray-900 text-sm">{role.name}</p>
                </td>

                <td className="px-5 py-4 text-sm text-gray-500 max-w-xs">
                  {role.description ?? <span className="text-gray-300 italic">No description</span>}
                </td>

                <td className="px-5 py-4">
                  {role.isSystem ? (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-purple-100 text-purple-700">
                      System
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-600">
                      Custom
                    </span>
                  )}
                </td>

                <td className="px-5 py-4">
                  {role.isSystem ? (
                    <span className="text-xs text-gray-300 italic">Protected</span>
                  ) : canManage ? (
                    <button
                      onClick={() => handleDelete(role.id, role.name)}
                      disabled={isDeleting}
                      className="text-xs text-red-500 hover:text-red-700 font-medium transition disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      Delete
                    </button>
                  ) : (
                    <span className="text-xs text-gray-300 italic">—</span>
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
