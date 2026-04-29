/**
 * src/components/tenants/TenantDetailPanel.tsx
 *
 * Slide-over panel that shows the full detail of a single tenant.
 * Opens when the admin clicks a firm name in TenantTable.
 * Closes via the × button, Escape key, or clicking the backdrop.
 */

"use client";

import { useEffect } from "react";
import Image from "next/image";
import { Tenant } from "@/types";
import { formatDate, formatPrice, getTenantStatusColor } from "@/lib/utils";

interface TenantDetailPanelProps {
  tenant: Tenant;
  onClose: () => void;
  onEdit: (tenant: Tenant) => void;
}

const FIELD = ({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}) => (
  <div>
    <p className="text-xs font-medium text-gray-400 uppercase tracking-wider mb-0.5">
      {label}
    </p>
    <p className="text-sm text-gray-800">{value}</p>
  </div>
);

export default function TenantDetailPanel({
  tenant,
  onClose,
  onEdit,
}: TenantDetailPanelProps) {
  // Close on Escape
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [onClose]);

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/30 z-40"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Panel */}
      <aside className="fixed right-0 top-0 h-full w-full max-w-md bg-white shadow-2xl z-50 flex flex-col">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 flex-shrink-0">
          <h2 className="text-base font-semibold text-gray-900">Tenant Details</h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition"
            aria-label="Close panel"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">

          {/* Identity */}
          <div className="flex items-center gap-4">
            {tenant.logo ? (
              <div className="relative w-14 h-14 flex-shrink-0 rounded-xl overflow-hidden border border-gray-200">
                <Image
                  src={tenant.logo}
                  alt={`${tenant.name} logo`}
                  fill
                  sizes="56px"
                  className="object-cover"
                  unoptimized
                />
              </div>
            ) : (
              <div
                className="w-14 h-14 flex-shrink-0 rounded-xl flex items-center justify-center text-white text-xl font-bold"
                style={{ backgroundColor: tenant.colorCode ?? "#6B7280" }}
              >
                {tenant.name.charAt(0).toUpperCase()}
              </div>
            )}
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-semibold text-gray-900">{tenant.name}</h3>
                {tenant.colorCode && (
                  <span
                    className="w-3 h-3 rounded-full border border-gray-200 inline-block flex-shrink-0"
                    style={{ backgroundColor: tenant.colorCode }}
                    title={`Brand color: ${tenant.colorCode}`}
                  />
                )}
              </div>
              <p className="text-xs text-gray-400 font-mono mt-0.5">{tenant.slug}</p>
            </div>
          </div>

          {/* Status badge */}
          <div>
            <p className="text-xs font-medium text-gray-400 uppercase tracking-wider mb-1">Status</p>
            <span
              className={`inline-block text-xs font-semibold px-2.5 py-1 rounded-full ${getTenantStatusColor(tenant.status)}`}
            >
              {tenant.status.charAt(0) + tenant.status.slice(1).toLowerCase()}
            </span>
          </div>

          <hr className="border-gray-100" />

          {/* Contact */}
          <div className="space-y-3">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Contact</p>
            <FIELD label="Email" value={tenant.email} />
            <FIELD label="Domain" value={<span className="font-mono">{tenant.domain}</span>} />
            <FIELD label="Phone" value={tenant.phone ?? <span className="text-gray-400 italic">Not provided</span>} />
            <FIELD label="Address" value={tenant.address ?? <span className="text-gray-400 italic">Not provided</span>} />
          </div>

          <hr className="border-gray-100" />

          {/* Branding */}
          <div className="space-y-3">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Branding</p>
            <FIELD
              label="Brand Color"
              value={
                tenant.colorCode ? (
                  <span className="flex items-center gap-2">
                    <span
                      className="w-4 h-4 rounded-full border border-gray-200 inline-block"
                      style={{ backgroundColor: tenant.colorCode }}
                    />
                    <span className="font-mono">{tenant.colorCode}</span>
                  </span>
                ) : (
                  <span className="text-gray-400 italic">Not set</span>
                )
              }
            />
            <FIELD
              label="Logo"
              value={tenant.logo ? (
                <a
                  href={tenant.logo}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-brand-600 hover:underline truncate block max-w-xs"
                >
                  {tenant.logo}
                </a>
              ) : (
                <span className="text-gray-400 italic">No logo</span>
              )}
            />
          </div>

          <hr className="border-gray-100" />

          {/* Subscription */}
          <div className="space-y-3">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Subscription</p>
            <FIELD
              label="Pricing Plan"
              value={
                tenant.plan ? (
                  <span>
                    {tenant.plan.name}{" "}
                    <span className="text-gray-400 text-xs">
                      ({formatPrice(tenant.plan.price, tenant.plan.currency)}/mo)
                    </span>
                  </span>
                ) : (
                  <span className="text-gray-400 italic">No plan assigned</span>
                )
              }
            />
          </div>

          <hr className="border-gray-100" />

          {/* Timestamps */}
          <div className="space-y-3">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Record</p>
            <FIELD label="Created" value={formatDate(tenant.createdAt)} />
            <FIELD label="Last Updated" value={formatDate(tenant.updatedAt)} />
            <FIELD label="Tenant ID" value={<span className="font-mono text-xs text-gray-500">{tenant.id}</span>} />
          </div>

        </div>

        {/* Footer actions */}
        <div className="flex items-center gap-3 px-6 py-4 border-t border-gray-200 flex-shrink-0">
          <button
            onClick={() => { onClose(); onEdit(tenant); }}
            className="flex-1 px-4 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg
                       hover:bg-brand-600 transition"
          >
            Edit Tenant
          </button>
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300
                       rounded-lg hover:bg-gray-50 transition"
          >
            Close
          </button>
        </div>

      </aside>
    </>
  );
}
