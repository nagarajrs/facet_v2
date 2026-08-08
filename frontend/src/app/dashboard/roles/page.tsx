/**
 * src/app/dashboard/roles/page.tsx
 *
 * Roles management page.
 *
 * Displays all system and custom roles. Admins can add custom roles here.
 * System roles (seeded by Xovo Systems) are read-only and cannot be deleted.
 *
 * These roles will be used by tenant admins when managing their staff users
 * inside the tenant portal — a feature planned for a future milestone.
 */

"use client";

import { useEffect, useState, useCallback } from "react";
import Header from "@/components/layout/Header";
import RoleList from "@/components/roles/RoleList";
import AddRoleModal from "@/components/roles/AddRoleModal";
import api from "@/lib/api";
import { ApiSuccess, Role } from "@/types";

/**
 * RolesPage component.
 *
 * Manages the roles list view:
 *  - Fetches all roles on mount.
 *  - Allows admins to add custom roles via the AddRoleModal.
 *  - Re-fetches after any mutation.
 */
export default function RolesPage() {
  /** Array of role records displayed in the table. */
  const [roles, setRoles] = useState<Role[]>([]);

  /** True while the roles API call is in flight. */
  const [loading, setLoading] = useState(true);

  /** Error message shown if the API call fails. */
  const [error, setError] = useState<string | null>(null);

  /** Controls visibility of the Add Role modal. */
  const [showAddModal, setShowAddModal] = useState(false);

  /**
   * Fetches the full list of roles from the API.
   * Wrapped in useCallback so it can be passed as a stable reference to child components.
   */
  const fetchRoles = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<ApiSuccess<Role[]>>("/roles");
      setRoles(res.data.data);
    } catch {
      setError("Failed to load roles.");
    } finally {
      setLoading(false);
    }
  }, []);

  // Fetch roles on mount
  useEffect(() => {
    fetchRoles();
  }, [fetchRoles]);

  /**
   * Called after AddRoleModal successfully creates a role.
   * Closes the modal and refreshes the list.
   */
  function handleRoleCreated(): void {
    setShowAddModal(false);
    fetchRoles();
  }

  /** Count of system vs custom roles for the summary line. */
  const systemCount = roles.filter((r) => r.isSystem).length;
  const customCount = roles.filter((r) => !r.isSystem).length;

  return (
    <>
      <Header title="Roles" />

      <div className="p-6 space-y-5">

        {/* ── Info banner ────────────────────────────────────────────────── */}
        <div className="bg-purple-50 border border-purple-200 rounded-xl px-5 py-4">
          <div className="flex items-start gap-3">
            {/* Shield icon */}
            <svg
              className="w-5 h-5 text-purple-500 mt-0.5 flex-shrink-0"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={1.8}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
              />
            </svg>
            <div>
              <p className="text-sm font-semibold text-purple-800">
                Role Management — Coming to Tenant Portal
              </p>
              <p className="text-sm text-purple-700 mt-1">
                These roles are available for tenant admins to assign to their staff when the
                tenant user management portal is released. System roles are managed by Xovo Systems
                and cannot be deleted. You may add custom roles that all tenants can use.
              </p>
            </div>
          </div>
        </div>

        {/* ── Toolbar ─────────────────────────────────────────────────────── */}
        <div className="flex items-center justify-between gap-4 flex-wrap">

          {/* Role counts summary */}
          {!loading && (
            <p className="text-sm text-gray-500">
              {systemCount} system role{systemCount !== 1 ? "s" : ""}
              {customCount > 0 && `, ${customCount} custom role${customCount !== 1 ? "s" : ""}`}
            </p>
          )}

          {/* Add custom role button */}
          <button
            onClick={() => setShowAddModal(true)}
            className="px-4 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg
                       hover:bg-brand-600 transition flex items-center gap-2 ml-auto"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            Add Custom Role
          </button>
        </div>

        {/* ── Loading ─────────────────────────────────────────────────────── */}
        {loading && (
          <p className="text-gray-400 text-sm">Loading roles…</p>
        )}

        {/* ── Error ───────────────────────────────────────────────────────── */}
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm">
            {error}
          </div>
        )}

        {/* ── Role table ──────────────────────────────────────────────────── */}
        {!loading && !error && (
          <RoleList roles={roles} onRefresh={fetchRoles} />
        )}

      </div>

      {/* Add Role Modal */}
      {showAddModal && (
        <AddRoleModal
          onSuccess={handleRoleCreated}
          onClose={() => setShowAddModal(false)}
        />
      )}
    </>
  );
}
