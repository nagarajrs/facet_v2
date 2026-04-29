/**
 * src/components/tenants/TenantTable.tsx
 *
 * Data table for displaying the list of tenants.
 *
 * Columns:
 *   Firm        – logo thumbnail + brand color swatch, name, slug
 *   Domain      – primary domain (or "—" if not set)
 *   Email       – primary contact email
 *   Status      – inline dropdown to change lifecycle status
 *   Plan        – assigned pricing plan name + price
 *   Created     – formatted creation date
 *   Actions     – delete button
 */

"use client";

import { useState } from "react";
import Image from "next/image";
import api from "@/lib/api";
import { Tenant, TenantStatus } from "@/types";
import { formatDate, formatPrice, getTenantStatusColor } from "@/lib/utils";
import { ApiSuccess } from "@/types";

/**
 * Props for the TenantTable component.
 */
interface TenantTableProps {
  /** The array of tenant records to display. */
  tenants: Tenant[];

  /** Called after any mutating action (status change, delete) to refresh data. */
  onRefresh: () => void;

  /** Called when the admin clicks the firm name to open the detail panel. */
  onView: (tenant: Tenant) => void;

  /** Called when the admin clicks the Edit button on a row. */
  onEdit: (tenant: Tenant) => void;
}

/**
 * Status options available in the inline status dropdown.
 * Maps display labels to TenantStatus enum values.
 */
const STATUS_OPTIONS: { label: string; value: TenantStatus }[] = [
  { label: "Active",    value: "ACTIVE" },
  { label: "Trial",     value: "TRIAL" },
  { label: "Suspended", value: "SUSPENDED" },
  { label: "Inactive",  value: "INACTIVE" },
];

/**
 * TenantTable component.
 *
 * Renders a responsive table with inline action controls.
 * Status changes fire immediately via PATCH /api/tenants/:id/status.
 * Deletion is confirmed before calling DELETE /api/tenants/:id.
 *
 * @param tenants   - Array of tenant records to display.
 * @param onRefresh - Callback to reload the tenant list after mutations.
 */
export default function TenantTable({ tenants, onRefresh, onView, onEdit }: TenantTableProps) {
  /**
   * ID of the tenant whose row is currently waiting for an API response.
   * Enables per-row loading states without blocking the rest of the table.
   */
  const [loadingId, setLoadingId] = useState<string | null>(null);

  /**
   * Sends a status change to PATCH /api/tenants/:id/status and refreshes the list.
   *
   * @param id     - The tenant's CUID.
   * @param status - The new TenantStatus to apply.
   */
  async function handleStatusChange(id: string, status: TenantStatus): Promise<void> {
    setLoadingId(id);
    try {
      await api.patch<ApiSuccess<Tenant>>(`/tenants/${id}/status`, { status });
      onRefresh();
    } catch {
      alert("Failed to update tenant status. Please try again.");
    } finally {
      setLoadingId(null);
    }
  }

  /**
   * Confirms and then permanently deletes a tenant record.
   *
   * @param id   - The tenant's CUID.
   * @param name - The tenant's display name (shown in the confirm dialog).
   */
  async function handleDelete(id: string, name: string): Promise<void> {
    if (!window.confirm(`Delete "${name}"? This cannot be undone.`)) return;

    setLoadingId(id);
    try {
      await api.delete(`/tenants/${id}`);
      onRefresh();
    } catch {
      alert("Failed to delete tenant. Please try again.");
    } finally {
      setLoadingId(null);
    }
  }

  if (tenants.length === 0) {
    return (
      <div className="text-center py-16 text-gray-400 text-sm">
        No tenants found. Click "Add Tenant" to create the first one.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-gray-200 shadow-sm">
      <table className="min-w-full divide-y divide-gray-200 bg-white">

        {/* Table header */}
        <thead className="bg-surface-50">
          <tr>
            {["Firm", "Domain", "Email", "Status", "Plan", "Created", "Actions"].map(col => (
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
          {tenants.map((tenant) => {
            /** Whether this row is waiting for an in-flight API response. */
            const isLoading = loadingId === tenant.id;

            return (
              <tr
                key={tenant.id}
                className={isLoading ? "opacity-50" : "hover:bg-surface-50"}
              >

                {/* ── Firm ─────────────────────────────────────────────── */}
                <td className="px-5 py-4">
                  <button
                    onClick={() => onView(tenant)}
                    disabled={isLoading}
                    className="flex items-center gap-3 text-left hover:opacity-80 transition disabled:opacity-40"
                  >
                    {/* Logo thumbnail or initials placeholder */}
                    {tenant.logo ? (
                      <div className="relative w-9 h-9 flex-shrink-0 rounded-lg overflow-hidden border border-gray-200">
                        <Image
                          src={tenant.logo}
                          alt={`${tenant.name} logo`}
                          fill
                          sizes="36px"
                          className="object-cover"
                          unoptimized
                        />
                      </div>
                    ) : (
                      <div
                        className="w-9 h-9 flex-shrink-0 rounded-lg flex items-center justify-center
                                   text-xs font-bold text-white"
                        style={{ backgroundColor: tenant.colorCode ?? "#6B7280" }}
                        aria-hidden="true"
                      >
                        {tenant.name.charAt(0).toUpperCase()}
                      </div>
                    )}

                    {/* Name, slug, and optional color swatch */}
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="font-medium text-gray-900 text-sm leading-tight hover:text-brand-600 transition">
                          {tenant.name}
                        </p>
                        {tenant.colorCode && (
                          <span
                            className="w-3 h-3 rounded-full border border-gray-200 flex-shrink-0"
                            style={{ backgroundColor: tenant.colorCode }}
                            title={`Brand color: ${tenant.colorCode}`}
                            aria-hidden="true"
                          />
                        )}
                      </div>
                      <p className="text-xs text-gray-400 mt-0.5">{tenant.slug}</p>
                    </div>
                  </button>
                </td>

                {/* ── Domain ───────────────────────────────────────────── */}
                <td className="px-5 py-4 text-sm text-gray-600">
                  <span className="font-mono text-xs">{tenant.domain}</span>
                </td>

                {/* ── Email ────────────────────────────────────────────── */}
                <td className="px-5 py-4 text-sm text-gray-600">
                  {tenant.email}
                </td>

                {/* ── Status badge + inline dropdown ────────────────────── */}
                <td className="px-5 py-4">
                  <select
                    value={tenant.status}
                    disabled={isLoading}
                    onChange={(e) =>
                      handleStatusChange(tenant.id, e.target.value as TenantStatus)
                    }
                    className={`text-xs font-medium px-2 py-1 rounded-full border-0 cursor-pointer
                                focus:outline-none focus:ring-2 focus:ring-brand-500
                                ${getTenantStatusColor(tenant.status)}`}
                  >
                    {STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </td>

                {/* ── Assigned plan ────────────────────────────────────── */}
                <td className="px-5 py-4 text-sm text-gray-600">
                  {tenant.plan ? (
                    <span>
                      {tenant.plan.name}
                      <span className="text-gray-400 ml-1 text-xs">
                        {formatPrice(tenant.plan.price, tenant.plan.currency)}/mo
                      </span>
                    </span>
                  ) : (
                    <span className="text-gray-400 italic">No plan</span>
                  )}
                </td>

                {/* ── Created date ─────────────────────────────────────── */}
                <td className="px-5 py-4 text-sm text-gray-500">
                  {formatDate(tenant.createdAt)}
                </td>

                {/* ── Actions: Edit + Delete ───────────────────────────── */}
                <td className="px-5 py-4">
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => onEdit(tenant)}
                      disabled={isLoading}
                      className="text-xs text-brand-600 hover:text-brand-800 font-medium transition
                                 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      Edit
                    </button>
                    <span className="text-gray-200 select-none">|</span>
                    <button
                      onClick={() => handleDelete(tenant.id, tenant.name)}
                      disabled={isLoading}
                      className="text-xs text-red-500 hover:text-red-700 font-medium transition
                                 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      Delete
                    </button>
                  </div>
                </td>

              </tr>
            );
          })}
        </tbody>

      </table>
    </div>
  );
}
