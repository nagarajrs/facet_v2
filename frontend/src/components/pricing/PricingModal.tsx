/**
 * src/components/pricing/PricingModal.tsx
 *
 * Modal dialog for creating and editing pricing plans.
 * Used by the Pricing page for both "Add Plan" and "Edit Plan" flows.
 */

"use client";

import { useState, FormEvent } from "react";
import api from "@/lib/api";
import {
  ApiSuccess,
  PricingPlan,
  CreatePricingPlanPayload,
  UpdatePricingPlanPayload,
} from "@/types";

/**
 * Props for the PricingModal component.
 */
interface PricingModalProps {
  /**
   * When provided, the modal operates in "edit" mode pre-populated with
   * this plan's data. When null, it operates in "create" mode.
   */
  plan: PricingPlan | null;

  /** Called after a successful create or update to trigger list refresh. */
  onSuccess: () => void;

  /** Called when the user dismisses the modal. */
  onClose: () => void;
}

/**
 * PricingModal component.
 *
 * Handles both creation (POST /api/pricing) and editing (PUT /api/pricing/:id)
 * of pricing plans. The `features` field is managed as a newline-delimited
 * textarea for easy input, then split into an array before submission.
 *
 * @param plan      - Existing plan for edit mode, or null for create mode.
 * @param onSuccess - Callback invoked after a successful API call.
 * @param onClose   - Callback invoked when the modal is closed.
 */
export default function PricingModal({ plan, onSuccess, onClose }: PricingModalProps) {
  /** Whether this modal is editing an existing plan (true) or creating one (false). */
  const isEditing = plan !== null;

  /** Plan name — required. */
  const [name, setName] = useState(plan?.name ?? "");

  /** Optional marketing description. */
  const [description, setDescription] = useState(plan?.description ?? "");

  /** Monthly price — required, numeric. */
  const [price, setPrice] = useState(plan?.price ?? "0");

  /** ISO 4217 currency code. */
  const [currency, setCurrency] = useState(plan?.currency ?? "INR");

  /**
   * Maximum user seats as a string (empty = unlimited).
   * String type avoids controlled/uncontrolled input issues with null.
   */
  const [maxUsers, setMaxUsers] = useState(
    plan?.maxUsers != null ? String(plan.maxUsers) : ""
  );

  /** Maximum active projects (empty = unlimited). */
  const [maxProjects, setMaxProjects] = useState(
    plan?.maxProjects != null ? String(plan.maxProjects) : ""
  );

  /**
   * Features as a newline-delimited string for the textarea.
   * Split into an array before sending to the API.
   */
  const [featuresText, setFeaturesText] = useState(
    (plan?.features ?? []).join("\n")
  );

  /** Whether this plan is active (only relevant in edit mode). */
  const [isActive, setIsActive] = useState(plan?.isActive ?? true);

  /** API error message to display below the form. */
  const [error, setError] = useState<string | null>(null);

  /** True while the API request is in flight. */
  const [loading, setLoading] = useState(false);

  /**
   * Handles form submission.
   * Converts textarea features to an array, then calls create or update API.
   *
   * @param e - React form submit event.
   */
  async function handleSubmit(e: FormEvent<HTMLFormElement>): Promise<void> {
    e.preventDefault();
    setError(null);
    setLoading(true);

    /** Convert newline-delimited features textarea to a clean string array. */
    const features = featuresText
      .split("\n")
      .map((f) => f.trim())
      .filter(Boolean);

    try {
      if (isEditing && plan) {
        const payload: UpdatePricingPlanPayload = {
          name,
          description: description || undefined,
          price: parseFloat(price),
          currency,
          maxUsers: maxUsers ? parseInt(maxUsers, 10) : null,
          maxProjects: maxProjects ? parseInt(maxProjects, 10) : null,
          features,
          isActive,
        };
        await api.put<ApiSuccess<PricingPlan>>(`/pricing/${plan.id}`, payload);
      } else {
        const payload: CreatePricingPlanPayload = {
          name,
          description: description || undefined,
          price: parseFloat(price),
          currency,
          maxUsers: maxUsers ? parseInt(maxUsers, 10) : null,
          maxProjects: maxProjects ? parseInt(maxProjects, 10) : null,
          features,
        };
        await api.post<ApiSuccess<PricingPlan>>("/pricing", payload);
      }

      onSuccess();
    } catch (err: unknown) {
      const axiosErr = err as { response?: { data?: { error?: { message?: string } } } };
      setError(
        axiosErr.response?.data?.error?.message ??
          `Failed to ${isEditing ? "update" : "create"} pricing plan.`
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 bg-black/50 z-40 flex items-center justify-center p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg z-50 max-h-[90vh] overflow-y-auto">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 sticky top-0 bg-white">
          <h2 className="text-lg font-semibold text-gray-900">
            {isEditing ? "Edit Pricing Plan" : "New Pricing Plan"}
          </h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">

          {/* Plan Name */}
          <div>
            <label htmlFor="p-name" className="block text-sm font-medium text-gray-700 mb-1">
              Plan Name <span className="text-red-500">*</span>
            </label>
            <input
              id="p-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Professional"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                         focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
            />
          </div>

          {/* Description */}
          <div>
            <label htmlFor="p-desc" className="block text-sm font-medium text-gray-700 mb-1">
              Description <span className="text-gray-400 font-normal">(optional)</span>
            </label>
            <textarea
              id="p-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="For growing architectural firms…"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                         focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent resize-none"
            />
          </div>

          {/* Price + Currency */}
          <div className="flex gap-3">
            <div className="flex-1">
              <label htmlFor="p-price" className="block text-sm font-medium text-gray-700 mb-1">
                Monthly Price <span className="text-red-500">*</span>
              </label>
              <input
                id="p-price"
                type="number"
                min="0"
                step="0.01"
                required
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="149.00"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                           focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
              />
            </div>
            <div className="w-28">
              <label htmlFor="p-currency" className="block text-sm font-medium text-gray-700 mb-1">
                Currency
              </label>
              <select
                id="p-currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white
                           focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
              >
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
                <option value="AUD">AUD</option>
                <option value="INR">INR</option>
              </select>
            </div>
          </div>

          {/* Max Users + Max Projects */}
          <div className="flex gap-3">
            <div className="flex-1">
              <label htmlFor="p-users" className="block text-sm font-medium text-gray-700 mb-1">
                Max Users <span className="text-gray-400 font-normal">(blank = unlimited)</span>
              </label>
              <input
                id="p-users"
                type="number"
                min="1"
                value={maxUsers}
                onChange={(e) => setMaxUsers(e.target.value)}
                placeholder="25"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                           focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
              />
            </div>
            <div className="flex-1">
              <label htmlFor="p-projects" className="block text-sm font-medium text-gray-700 mb-1">
                Max Projects <span className="text-gray-400 font-normal">(blank = unlimited)</span>
              </label>
              <input
                id="p-projects"
                type="number"
                min="1"
                value={maxProjects}
                onChange={(e) => setMaxProjects(e.target.value)}
                placeholder="Unlimited"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                           focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
              />
            </div>
          </div>

          {/* Features */}
          <div>
            <label htmlFor="p-features" className="block text-sm font-medium text-gray-700 mb-1">
              Features <span className="text-gray-400 font-normal">(one per line)</span>
            </label>
            <textarea
              id="p-features"
              rows={5}
              value={featuresText}
              onChange={(e) => setFeaturesText(e.target.value)}
              placeholder={"Unlimited projects\nDocument management\nPriority support"}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                         focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent font-mono"
            />
          </div>

          {/* Active toggle (edit mode only) */}
          {isEditing && (
            <div className="flex items-center gap-3">
              <input
                id="p-active"
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="w-4 h-4 text-brand-500 rounded"
              />
              <label htmlFor="p-active" className="text-sm font-medium text-gray-700">
                Plan is active (visible for new tenant assignments)
              </label>
            </div>
          )}

          {/* Error */}
          {error && (
            <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">
              {error}
            </p>
          )}

          {/* Actions */}
          <div className="flex justify-end gap-3 pt-2">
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
              disabled={loading || !name || !price}
              className="px-4 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg
                         hover:bg-brand-600 transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading
                ? isEditing ? "Saving…" : "Creating…"
                : isEditing ? "Save Changes" : "Create Plan"}
            </button>
          </div>

        </form>
      </div>
    </div>
  );
}
