/**
 * src/app/dashboard/page.tsx
 *
 * Dashboard home page — overview statistics for the admin console.
 * Shows total tenants, active tenants, and pricing plans at a glance.
 */

"use client";

import { useEffect, useState } from "react";
import Header from "@/components/layout/Header";
import api from "@/lib/api";
import { ApiSuccess, TenantListResponse, PricingPlan } from "@/types";

/**
 * Shape of the aggregated stats displayed on the dashboard overview cards.
 */
interface DashboardStats {
  /** Total number of tenant records in the system. */
  totalTenants: number;

  /** Number of tenants with ACTIVE status. */
  activeTenants: number;

  /** Number of tenants on a TRIAL. */
  trialTenants: number;

  /** Total number of active pricing plans. */
  activePlans: number;
}

/**
 * A single stat card displayed on the dashboard overview.
 */
interface StatCardProps {
  /** Card title (e.g. "Total Tenants"). */
  label: string;

  /** The numeric value to display prominently. */
  value: number | string;

  /** Tailwind colour class for the card's accent bar. */
  accentColor: string;
}

/**
 * StatCard renders one summary metric in the dashboard overview grid.
 *
 * @param label       - Descriptive label below the number.
 * @param value       - The stat value to display.
 * @param accentColor - Tailwind bg-* class for the left accent border.
 */
function StatCard({ label, value, accentColor }: StatCardProps) {
  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 flex items-center gap-4">
      {/* Accent bar */}
      <div className={`w-1.5 h-12 rounded-full ${accentColor} flex-shrink-0`} />
      <div>
        <p className="text-3xl font-bold text-gray-900">{value}</p>
        <p className="text-sm text-gray-500 mt-0.5">{label}</p>
      </div>
    </div>
  );
}

/**
 * DashboardPage component.
 *
 * Fetches tenant and pricing data in parallel on mount and displays
 * aggregated statistics in a card grid.
 */
export default function DashboardPage() {
  /**
   * Aggregated statistics for the overview cards.
   * Null while loading.
   */
  const [stats, setStats] = useState<DashboardStats | null>(null);

  /** True while the API requests are in flight. */
  const [loading, setLoading] = useState(true);

  /** Error message displayed if the data fetch fails. */
  const [error, setError] = useState<string | null>(null);

  // Fetch data on component mount
  useEffect(() => {
    async function fetchStats(): Promise<void> {
      try {
        // Fetch tenants and plans in parallel
        const [tenantsRes, plansRes] = await Promise.all([
          api.get<ApiSuccess<TenantListResponse>>("/tenants?limit=1000"),
          api.get<ApiSuccess<PricingPlan[]>>("/pricing"),
        ]);

        const tenants = tenantsRes.data.data.tenants;
        const plans = plansRes.data.data;

        setStats({
          totalTenants: tenantsRes.data.data.total,
          activeTenants: tenants.filter((t) => t.status === "ACTIVE").length,
          trialTenants: tenants.filter((t) => t.status === "TRIAL").length,
          activePlans: plans.filter((p) => p.isActive).length,
        });
      } catch {
        setError("Failed to load dashboard statistics.");
      } finally {
        setLoading(false);
      }
    }

    fetchStats();
  }, []);

  return (
    <>
      <Header title="Dashboard" />

      <div className="p-6 space-y-6">

        {/* Stats grid */}
        {loading && (
          <p className="text-gray-500 text-sm">Loading statistics…</p>
        )}

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm">
            {error}
          </div>
        )}

        {stats && (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
            <StatCard
              label="Total Tenants"
              value={stats.totalTenants}
              accentColor="bg-brand-500"
            />
            <StatCard
              label="Active Tenants"
              value={stats.activeTenants}
              accentColor="bg-green-500"
            />
            <StatCard
              label="Trial Tenants"
              value={stats.trialTenants}
              accentColor="bg-blue-400"
            />
            <StatCard
              label="Active Pricing Plans"
              value={stats.activePlans}
              accentColor="bg-purple-500"
            />
          </div>
        )}

        {/* Welcome message */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
          <h3 className="font-semibold text-gray-900 mb-1">Welcome to the Archline Admin Console</h3>
          <p className="text-sm text-gray-500">
            Use the sidebar to manage tenants (architectural firms) and configure
            pricing plans. All changes take effect immediately.
          </p>
        </div>

      </div>
    </>
  );
}
