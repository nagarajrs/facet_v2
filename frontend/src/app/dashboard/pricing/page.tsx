/**
 * src/app/dashboard/pricing/page.tsx
 *
 * Pricing plan management page.
 * Displays all plans (active and inactive) as cards with edit, deactivate,
 * and delete controls. An "Add Plan" button opens the PricingModal.
 */

"use client";

import { useEffect, useState, useCallback } from "react";
import Header from "@/components/layout/Header";
import PricingModal from "@/components/pricing/PricingModal";
import api from "@/lib/api";
import { ApiSuccess, PricingPlan } from "@/types";
import { formatPrice, formatDate } from "@/lib/utils";

/**
 * PricingPage component.
 *
 * Fetches all pricing plans (including inactive) and displays them as cards.
 * Admins can create new plans, edit existing ones, deactivate, or hard-delete
 * plans that have no tenants subscribed.
 */
export default function PricingPage() {
  /** Array of all pricing plan records (active + inactive). */
  const [plans, setPlans] = useState<PricingPlan[]>([]);

  /** True while the API request is in flight. */
  const [loading, setLoading] = useState(true);

  /** Error message shown if the fetch fails. */
  const [error, setError] = useState<string | null>(null);

  /**
   * The plan currently open in the edit modal.
   * Null means no modal is open; undefined means the "create" modal is open.
   */
  const [modalPlan, setModalPlan] = useState<PricingPlan | null | undefined>(
    undefined
  );

  /** ID of the plan currently being mutated (deactivate/delete in flight). */
  const [loadingId, setLoadingId] = useState<string | null>(null);

  /**
   * Fetches all pricing plans from the API.
   * `includeInactive=true` ensures deactivated plans are visible to admins.
   */
  const fetchPlans = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<ApiSuccess<PricingPlan[]>>(
        "/pricing?includeInactive=true"
      );
      setPlans(res.data.data);
    } catch {
      setError("Failed to load pricing plans.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPlans();
  }, [fetchPlans]);

  /**
   * Soft-deletes a plan by marking it inactive.
   * Existing tenant subscriptions are unaffected.
   *
   * @param id - The plan's CUID.
   */
  async function handleDeactivate(id: string): Promise<void> {
    if (!window.confirm("Deactivate this plan? It will no longer be assignable to new tenants.")) return;
    setLoadingId(id);
    try {
      await api.patch(`/pricing/${id}/deactivate`);
      fetchPlans();
    } catch {
      alert("Failed to deactivate plan.");
    } finally {
      setLoadingId(null);
    }
  }

  /**
   * Permanently deletes a pricing plan.
   * The backend will reject this if any tenants are subscribed.
   *
   * @param id   - The plan's CUID.
   * @param name - Display name used in the confirmation prompt.
   */
  async function handleDelete(id: string, name: string): Promise<void> {
    if (!window.confirm(`Permanently delete "${name}"? This cannot be undone.`)) return;
    setLoadingId(id);
    try {
      await api.delete(`/pricing/${id}`);
      fetchPlans();
    } catch (err: unknown) {
      const axiosErr = err as { response?: { data?: { error?: { message?: string } } } };
      alert(axiosErr.response?.data?.error?.message ?? "Failed to delete plan.");
    } finally {
      setLoadingId(null);
    }
  }

  return (
    <>
      <Header title="Pricing Plans" />

      <div className="p-6 space-y-5">

        {/* Toolbar */}
        <div className="flex items-center justify-between">
          <p className="text-sm text-gray-500">
            {plans.length} plan{plans.length !== 1 ? "s" : ""} total
          </p>
          <button
            onClick={() => setModalPlan(null)}
            className="px-4 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg
                       hover:bg-brand-600 transition flex items-center gap-2"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            Add Plan
          </button>
        </div>

        {/* Loading */}
        {loading && <p className="text-gray-400 text-sm">Loading plans…</p>}

        {/* Error */}
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm">
            {error}
          </div>
        )}

        {/* Plans grid */}
        {!loading && !error && (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {plans.map((plan) => {
              /** Whether this card's actions are currently loading. */
              const isLoading = loadingId === plan.id;

              return (
                <div
                  key={plan.id}
                  className={`bg-white rounded-xl border shadow-sm p-5 flex flex-col gap-3
                    ${!plan.isActive ? "opacity-60 border-gray-200" : "border-gray-200"}`}
                >
                  {/* Plan header */}
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-gray-900">{plan.name}</h3>
                      {plan.description && (
                        <p className="text-xs text-gray-500 mt-0.5">{plan.description}</p>
                      )}
                    </div>
                    {/* Active / Inactive badge */}
                    <span
                      className={`text-xs font-medium px-2 py-0.5 rounded-full flex-shrink-0
                        ${plan.isActive
                          ? "bg-green-100 text-green-700"
                          : "bg-gray-100 text-gray-500"
                        }`}
                    >
                      {plan.isActive ? "Active" : "Inactive"}
                    </span>
                  </div>

                  {/* Price */}
                  <p className="text-2xl font-bold text-gray-900">
                    {formatPrice(plan.price, plan.currency)}
                    <span className="text-sm font-normal text-gray-400">/mo</span>
                  </p>

                  {/* Limits */}
                  <div className="flex gap-4 text-xs text-gray-500">
                    <span>
                      Users: {plan.maxUsers != null ? plan.maxUsers : "Unlimited"}
                    </span>
                    <span>
                      Projects: {plan.maxProjects != null ? plan.maxProjects : "Unlimited"}
                    </span>
                  </div>

                  {/* Features */}
                  {plan.features.length > 0 && (
                    <ul className="space-y-1">
                      {plan.features.slice(0, 4).map((feature, i) => (
                        <li key={i} className="flex items-center gap-2 text-xs text-gray-600">
                          <svg className="w-3.5 h-3.5 text-green-500 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                          </svg>
                          {feature}
                        </li>
                      ))}
                      {plan.features.length > 4 && (
                        <li className="text-xs text-gray-400">
                          +{plan.features.length - 4} more
                        </li>
                      )}
                    </ul>
                  )}

                  {/* Tenant count + date */}
                  <div className="flex items-center justify-between text-xs text-gray-400 pt-1 border-t border-gray-100">
                    <span>{plan._count.tenants} tenant{plan._count.tenants !== 1 ? "s" : ""}</span>
                    <span>Created {formatDate(plan.createdAt)}</span>
                  </div>

                  {/* Actions */}
                  <div className="flex gap-2 pt-1">
                    <button
                      onClick={() => setModalPlan(plan)}
                      disabled={isLoading}
                      className="flex-1 px-3 py-1.5 text-xs font-medium border border-gray-300
                                 text-gray-700 rounded-lg hover:bg-gray-50 transition
                                 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      Edit
                    </button>

                    {plan.isActive && (
                      <button
                        onClick={() => handleDeactivate(plan.id)}
                        disabled={isLoading}
                        className="flex-1 px-3 py-1.5 text-xs font-medium border border-yellow-300
                                   text-yellow-700 rounded-lg hover:bg-yellow-50 transition
                                   disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        Deactivate
                      </button>
                    )}

                    {plan._count.tenants === 0 && (
                      <button
                        onClick={() => handleDelete(plan.id, plan.name)}
                        disabled={isLoading}
                        className="flex-1 px-3 py-1.5 text-xs font-medium border border-red-300
                                   text-red-600 rounded-lg hover:bg-red-50 transition
                                   disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        Delete
                      </button>
                    )}
                  </div>

                </div>
              );
            })}
          </div>
        )}

      </div>

      {/* Create / Edit modal — rendered when modalPlan is not undefined */}
      {modalPlan !== undefined && (
        <PricingModal
          plan={modalPlan}
          onSuccess={() => {
            setModalPlan(undefined);
            fetchPlans();
          }}
          onClose={() => setModalPlan(undefined)}
        />
      )}
    </>
  );
}
