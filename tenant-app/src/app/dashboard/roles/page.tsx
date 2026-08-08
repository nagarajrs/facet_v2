"use client";

/**
 * src/app/dashboard/roles/page.tsx
 *
 * Role Masters — lists system roles (read-only) alongside this tenant's own
 * custom roles (creatable/deletable by admins). Custom roles are scoped to
 * this tenant only — another tenant's custom roles never appear here, and
 * this tenant's roles never leak into another tenant's list (see
 * backend/src/db/schema.ts's roles.tenantId).
 */

import { useState, useEffect, useCallback } from "react";
import { Plus, Loader2 } from "lucide-react";
import { rolesApi } from "@/lib/api";
import { getStoredUser } from "@/lib/auth";
import { canManageRoles } from "@/types";
import type { TenantRole } from "@/types";
import RoleList from "@/components/roles/RoleList";
import AddRoleModal from "@/components/roles/AddRoleModal";

export default function RolesPage() {
  const [roles, setRoles] = useState<TenantRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);

  const canManage = canManageRoles(getStoredUser());

  const fetchRoles = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await rolesApi.listManaged();
      if (res.success) {
        setRoles(res.data);
      } else {
        setError(res.error.message);
      }
    } catch {
      setError("Failed to load roles.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRoles();
  }, [fetchRoles]);

  const systemCount = roles.filter((r) => r.isSystem).length;
  const customCount = roles.length - systemCount;

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-lg font-semibold text-gray-900">Role Masters</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {systemCount} system role{systemCount === 1 ? "" : "s"} · {customCount} custom role{customCount === 1 ? "" : "s"}
          </p>
        </div>

        {canManage && (
          <button
            onClick={() => setShowAddModal(true)}
            className="flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white transition"
            style={{ backgroundColor: "var(--color-primary)" }}
          >
            <Plus className="w-4 h-4" />
            Add Custom Role
          </button>
        )}
      </div>

      {error && (
        <div className="mb-4 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
        </div>
      ) : (
        <RoleList roles={roles} canManage={canManage} onRefresh={fetchRoles} />
      )}

      {showAddModal && (
        <AddRoleModal
          onSuccess={() => {
            setShowAddModal(false);
            fetchRoles();
          }}
          onClose={() => setShowAddModal(false)}
        />
      )}
    </div>
  );
}
