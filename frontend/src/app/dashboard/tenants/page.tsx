/**
 * src/app/dashboard/tenants/page.tsx
 *
 * Tenants management page.
 * Lists all tenants with search/pagination, and provides an "Add Tenant" button
 * that opens the AddTenantModal.
 */

"use client";

import { useEffect, useState, useCallback } from "react";
import Header from "@/components/layout/Header";
import TenantTable from "@/components/tenants/TenantTable";
import TenantDetailPanel from "@/components/tenants/TenantDetailPanel";
import AddTenantModal from "@/components/tenants/AddTenantModal";
import EditTenantModal from "@/components/tenants/EditTenantModal";
import api from "@/lib/api";
import { ApiSuccess, Tenant, TenantListResponse, PricingPlan } from "@/types";

/**
 * TenantsPage component.
 *
 * Manages the full tenant list view:
 *  - Fetches tenants and active pricing plans on mount.
 *  - Supports real-time search (debounced via the input state change).
 *  - Shows the AddTenantModal when the "Add Tenant" button is clicked.
 *  - Re-fetches the list after successful tenant creation.
 */
export default function TenantsPage() {
  /** Array of tenant records currently displayed in the table. */
  const [tenants, setTenants] = useState<Tenant[]>([]);

  /** Total number of tenant records (for future pagination UI). */
  const [total, setTotal] = useState(0);

  /** Available active pricing plans — passed to AddTenantModal's plan selector. */
  const [plans, setPlans] = useState<PricingPlan[]>([]);

  /** Search string entered by the admin — filters tenants by name/email/slug. */
  const [search, setSearch] = useState("");

  /** True while the tenant list API call is in flight. */
  const [loading, setLoading] = useState(true);

  /** Error message shown if the API call fails. */
  const [error, setError] = useState<string | null>(null);

  /** Controls visibility of the Add Tenant modal. */
  const [showAddModal, setShowAddModal] = useState(false);

  /** The tenant being edited, or null when the edit modal is closed. */
  const [editingTenant, setEditingTenant] = useState<Tenant | null>(null);

  /** The tenant whose detail panel is open, or null when closed. */
  const [viewingTenant, setViewingTenant] = useState<Tenant | null>(null);

  /**
   * Fetches the tenant list from the API.
   * Wrapped in useCallback so it can be passed as a stable reference to child components.
   */
  const fetchTenants = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ limit: "50" });
      if (search) params.append("search", search);

      const res = await api.get<ApiSuccess<TenantListResponse>>(
        `/tenants?${params.toString()}`
      );
      setTenants(res.data.data.tenants);
      setTotal(res.data.data.total);
    } catch {
      setError("Failed to load tenants.");
    } finally {
      setLoading(false);
    }
  }, [search]);

  /**
   * Fetches active pricing plans once on mount.
   * Plans are used to populate the plan selector in AddTenantModal.
   */
  async function fetchPlans(): Promise<void> {
    try {
      const res = await api.get<ApiSuccess<PricingPlan[]>>("/pricing");
      setPlans(res.data.data.filter((p) => p.isActive));
    } catch {
      // Non-critical — the modal will show an empty plan list
    }
  }

  // Load tenants whenever the search term changes
  useEffect(() => {
    fetchTenants();
  }, [fetchTenants]);

  // Load plans once on mount
  useEffect(() => {
    fetchPlans();
  }, []);

  /**
   * Called after AddTenantModal successfully creates a tenant.
   * Closes the modal and refreshes the tenant list.
   */
  function handleTenantCreated(): void {
    setShowAddModal(false);
    fetchTenants();
  }

  /**
   * Called after EditTenantModal successfully saves changes.
   * Closes the modal and refreshes the tenant list.
   */
  function handleTenantUpdated(): void {
    setEditingTenant(null);
    fetchTenants();
  }

  // Keep the open detail panel's tenant snapshot in sync with the list after
  // any lifecycle action (status change, request/cancel-deletion, purge).
  useEffect(() => {
    if (viewingTenant) {
      const updated = tenants.find((t) => t.id === viewingTenant.id);
      if (updated) setViewingTenant(updated);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenants]);

  return (
    <>
      <Header title="Tenants" />

      <div className="p-6 space-y-5">

        {/* Toolbar: search + add button */}
        <div className="flex items-center justify-between gap-4 flex-wrap">

          {/* Search input */}
          <div className="relative flex-1 max-w-xs">
            <svg
              className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              type="search"
              placeholder="Search tenants…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 text-sm border border-gray-300 rounded-lg
                         focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
            />
          </div>

          {/* Total count */}
          <p className="text-sm text-gray-500 hidden sm:block">
            {total} tenant{total !== 1 ? "s" : ""}
          </p>

          {/* Add Tenant button */}
          <button
            onClick={() => setShowAddModal(true)}
            className="px-4 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg
                       hover:bg-brand-600 transition flex items-center gap-2"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            Add Tenant
          </button>
        </div>

        {/* Loading state */}
        {loading && (
          <p className="text-gray-400 text-sm">Loading tenants…</p>
        )}

        {/* Error state */}
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm">
            {error}
          </div>
        )}

        {/* Table */}
        {!loading && !error && (
          <TenantTable
            tenants={tenants}
            onRefresh={fetchTenants}
            onView={(tenant) => setViewingTenant(tenant)}
            onEdit={(tenant) => setEditingTenant(tenant)}
          />
        )}

      </div>

      {/* Add Tenant Modal */}
      {showAddModal && (
        <AddTenantModal
          plans={plans}
          onSuccess={handleTenantCreated}
          onClose={() => setShowAddModal(false)}
        />
      )}

      {/* Edit Tenant Modal */}
      {editingTenant && (
        <EditTenantModal
          tenant={editingTenant}
          plans={plans}
          onSuccess={handleTenantUpdated}
          onClose={() => setEditingTenant(null)}
        />
      )}

      {/* Tenant Detail Panel */}
      {viewingTenant && (
        <TenantDetailPanel
          tenant={viewingTenant}
          onClose={() => setViewingTenant(null)}
          onEdit={(tenant) => {
            setViewingTenant(null);
            setEditingTenant(tenant);
          }}
          onRefresh={fetchTenants}
        />
      )}
    </>
  );
}
