/**
 * src/components/tenants/AddTenantModal.tsx
 *
 * Modal dialog for creating a new tenant (architectural firm).
 *
 * The form is split into four logical sections:
 *   1. Firm Details  — name (req), email (req), domain (req), phone, address
 *   2. Tenant Admin  — name (req), email (req), temporary password (req, ≥ 8 chars)
 *   3. Branding      — logo (file upload or URL), brand color (optional)
 *   4. Subscription  — pricing plan (optional)
 *
 * The tenant admin and tenant are created atomically by the backend in one
 * database transaction — if either fails, neither is persisted.
 *
 * Logo upload flow:
 *   1. User picks a file → immediately posted to POST /api/upload/logo.
 *   2. The returned S3 URL is stored in state and sent as `logo` on submit.
 *   3. The file is never re-sent at submission time.
 */

"use client";

import { useState, FormEvent, ChangeEvent, useRef } from "react";
import api from "@/lib/api";
import { formatPrice } from "@/lib/utils";
import { isFreeMailDomain } from "@/lib/freeMailDomains";
import {
  ApiSuccess,
  Tenant,
  PricingPlan,
  CreateTenantPayload,
  UploadLogoResponse,
} from "@/types";

/**
 * Which logo input mode the user has selected.
 * - "none"   : no logo
 * - "upload" : choose a file → uploaded to S3 automatically
 * - "url"    : paste an external image URL
 */
type LogoMode = "none" | "upload" | "url";

/**
 * Props for AddTenantModal.
 */
interface AddTenantModalProps {
  /** Active pricing plans for the plan selector. */
  plans: PricingPlan[];
  /** Invoked after a tenant is successfully created. */
  onSuccess: () => void;
  /** Invoked when the user closes the modal without creating a tenant. */
  onClose: () => void;
}

/**
 * AddTenantModal component.
 *
 * Scrollable overlay modal with a four-section form.
 * Validates required fields client-side and delegates business logic to the API.
 */
export default function AddTenantModal({
  plans,
  onSuccess,
  onClose,
}: AddTenantModalProps) {

  // ── Section 1: Firm Details ───────────────────────────────────────────────
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [domain, setDomain] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");

  // ── Section 2: Tenant Admin ───────────────────────────────────────────────
  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  /** Toggle visibility of the admin password field. */
  const [showPassword, setShowPassword] = useState(false);

  // ── Section 3: Branding ───────────────────────────────────────────────────
  const [logoMode, setLogoMode] = useState<LogoMode>("none");
  /** Final logo URL to submit — set by S3 upload OR direct URL entry. */
  const [logoUrl, setLogoUrl] = useState("");
  /** Object URL for the in-browser preview image (upload mode only). */
  const [logoPreview, setLogoPreview] = useState("");
  const [logoUploading, setLogoUploading] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  /** Whether the admin wants to set a brand color. */
  const [colorEnabled, setColorEnabled] = useState(false);
  const [colorCode, setColorCode] = useState("#4F46E5");

  // ── Section 4: Subscription ───────────────────────────────────────────────
  const [planId, setPlanId] = useState("");

  // ── Form-level state ──────────────────────────────────────────────────────
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // ── Handlers ──────────────────────────────────────────────────────────────

  /**
   * Switches the logo input mode and resets any previous logo state.
   *
   * @param mode - The newly selected LogoMode.
   */
  function handleLogoModeChange(mode: LogoMode): void {
    setLogoMode(mode);
    setLogoUrl("");
    if (logoPreview) URL.revokeObjectURL(logoPreview);
    setLogoPreview("");
    setLogoError(null);
  }

  /**
   * Uploads the selected file immediately to POST /api/upload/logo.
   * Shows a local preview while the upload is in progress.
   *
   * @param e - The file input change event.
   */
  async function handleFileSelect(e: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = e.target.files?.[0];
    if (!file) return;

    if (logoPreview) URL.revokeObjectURL(logoPreview);
    setLogoPreview(URL.createObjectURL(file));
    setLogoUploading(true);
    setLogoError(null);
    setLogoUrl("");

    try {
      const formData = new FormData();
      formData.append("logo", file);

      const response = await api.post<ApiSuccess<UploadLogoResponse>>(
        "/upload/logo",
        formData,
        { headers: { "Content-Type": "multipart/form-data" } }
      );
      setLogoUrl(response.data.data.url);
    } catch (err: unknown) {
      const axiosErr = err as { response?: { data?: { error?: { message?: string } } } };
      setLogoError(
        axiosErr.response?.data?.error?.message ??
          "Logo upload failed. Please try again or use a URL instead."
      );
      URL.revokeObjectURL(logoPreview);
      setLogoPreview("");
    } finally {
      setLogoUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  /**
   * Submits the form.
   * Builds the CreateTenantPayload and posts to POST /api/tenants.
   *
   * @param e - React form submit event.
   */
  async function handleSubmit(e: FormEvent<HTMLFormElement>): Promise<void> {
    e.preventDefault();
    setError(null);

    if (logoUploading) {
      setError("Please wait for the logo upload to complete.");
      return;
    }

    setLoading(true);

    const payload: CreateTenantPayload = {
      name,
      email,
      domain,
      adminUser: {
        name: adminName,
        email: adminEmail,
        password: adminPassword,
      },
      ...(phone && { phone }),
      ...(address && { address }),
      ...(planId && { planId }),
      ...(logoUrl && { logo: logoUrl }),
      ...(colorEnabled && { colorCode }),
    };

    try {
      await api.post<ApiSuccess<Tenant>>("/tenants", payload);
      onSuccess();
    } catch (err: unknown) {
      const axiosErr = err as { response?: { data?: { error?: { message?: string } } } };
      setError(
        axiosErr.response?.data?.error?.message ?? "Failed to create tenant."
      );
    } finally {
      setLoading(false);
    }
  }

  /** Whether the submit button should be enabled. */
  const canSubmit =
    !loading &&
    !logoUploading &&
    name.trim() &&
    email.trim() &&
    domain.trim() &&
    adminName.trim() &&
    adminEmail.trim() &&
    adminPassword.length >= 8;

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div
      className="fixed inset-0 bg-black/50 z-40 flex items-center justify-center p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg z-50 flex flex-col max-h-[92vh]">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 flex-shrink-0">
          <h2 className="text-lg font-semibold text-gray-900">Add New Tenant</h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition"
            aria-label="Close modal"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Scrollable form body */}
        <div className="overflow-y-auto flex-1">
          <form onSubmit={handleSubmit} className="px-6 py-5 space-y-6">

            {/* ══════════════════════════════════════════════════════════════
                SECTION 1 — Firm Details
            ══════════════════════════════════════════════════════════════ */}
            <section>
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3">
                Firm Details
              </h3>
              <div className="space-y-3">

                {/* Firm Name */}
                <div>
                  <label htmlFor="t-name" className="block text-sm font-medium text-gray-700 mb-1">
                    Firm Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="t-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Acme Architects"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                               focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                  />
                </div>

                {/* Contact Email */}
                <div>
                  <label htmlFor="t-email" className="block text-sm font-medium text-gray-700 mb-1">
                    Contact Email <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="t-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="contact@acmearchitects.com"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                               focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                  />
                </div>

                {/* Domain — required */}
                <div>
                  <label htmlFor="t-domain" className="block text-sm font-medium text-gray-700 mb-1">
                    Domain <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="t-domain"
                    type="text"
                    required
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                    placeholder="acmearchitects.com"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                               focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                  />
                  {isFreeMailDomain(domain.trim()) && (
                    <p className="text-xs text-amber-600 mt-1">
                      This is a shared email provider — this firm can&apos;t be uniquely
                      identified by domain. Their users will log in with a workspace ID
                      (the tenant&apos;s slug) instead; you&apos;ll need to relay it to them
                      after creation.
                    </p>
                  )}
                </div>

                {/* Phone */}
                <div>
                  <label htmlFor="t-phone" className="block text-sm font-medium text-gray-700 mb-1">
                    Phone <span className="text-gray-400 font-normal">(optional)</span>
                  </label>
                  <input
                    id="t-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+1 555 000 0000"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                               focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                  />
                </div>

                {/* Address */}
                <div>
                  <label htmlFor="t-address" className="block text-sm font-medium text-gray-700 mb-1">
                    Address <span className="text-gray-400 font-normal">(optional)</span>
                  </label>
                  <textarea
                    id="t-address"
                    rows={2}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="123 Main St, New York, NY 10001"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                               focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent resize-none"
                  />
                </div>

              </div>
            </section>

            {/* Divider */}
            <hr className="border-gray-100" />

            {/* ══════════════════════════════════════════════════════════════
                SECTION 2 — Tenant Administrator
            ══════════════════════════════════════════════════════════════ */}
            <section>
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-1">
                Tenant Administrator
              </h3>
              <p className="text-xs text-gray-400 mb-3">
                This person will be the primary admin for the firm's Archline account.
                They should change this password after their first login.
              </p>
              <div className="space-y-3">

                {/* Admin Name */}
                <div>
                  <label htmlFor="a-name" className="block text-sm font-medium text-gray-700 mb-1">
                    Admin Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="a-name"
                    type="text"
                    required
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    placeholder="Jane Smith"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                               focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                  />
                </div>

                {/* Admin Email */}
                <div>
                  <label htmlFor="a-email" className="block text-sm font-medium text-gray-700 mb-1">
                    Admin Email <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="a-email"
                    type="email"
                    required
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    placeholder="jane@acmearchitects.com"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                               focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                  />
                </div>

                {/* Admin Temporary Password */}
                <div>
                  <label htmlFor="a-password" className="block text-sm font-medium text-gray-700 mb-1">
                    Temporary Password <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="a-password"
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={8}
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="Min. 8 characters"
                      className="w-full px-3 py-2 pr-10 border border-gray-300 rounded-lg text-sm
                                 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                    />
                    {/* Show/hide password toggle */}
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? (
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                            d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                        </svg>
                      ) : (
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                            d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                            d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                        </svg>
                      )}
                    </button>
                  </div>
                  {/* Strength hint */}
                  {adminPassword.length > 0 && adminPassword.length < 8 && (
                    <p className="text-xs text-amber-600 mt-1">
                      Password needs at least {8 - adminPassword.length} more character{8 - adminPassword.length !== 1 ? "s" : ""}.
                    </p>
                  )}
                </div>

              </div>
            </section>

            {/* Divider */}
            <hr className="border-gray-100" />

            {/* ══════════════════════════════════════════════════════════════
                SECTION 3 — Branding (optional)
            ══════════════════════════════════════════════════════════════ */}
            <section>
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3">
                Branding <span className="text-gray-400 font-normal normal-case text-xs">(optional)</span>
              </h3>
              <div className="space-y-4">

                {/* Logo */}
                <div>
                  <p className="text-sm font-medium text-gray-700 mb-2">Logo</p>
                  {/* Mode tab strip */}
                  <div className="flex rounded-lg border border-gray-300 overflow-hidden text-sm mb-3">
                    {(["none", "upload", "url"] as LogoMode[]).map((mode) => {
                      const label =
                        mode === "none" ? "No Logo" : mode === "upload" ? "Upload File" : "Use URL";
                      return (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => handleLogoModeChange(mode)}
                          className={`flex-1 py-2 text-center transition font-medium
                            ${logoMode === mode
                              ? "bg-brand-500 text-white"
                              : "text-gray-600 hover:bg-gray-50"
                            }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Upload mode */}
                  {logoMode === "upload" && (
                    <div className="space-y-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/gif,image/webp,image/svg+xml"
                        onChange={handleFileSelect}
                        className="sr-only"
                        aria-label="Choose logo file"
                      />
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          disabled={logoUploading}
                          onClick={() => fileInputRef.current?.click()}
                          className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300
                                     rounded-lg hover:bg-gray-50 transition disabled:opacity-50"
                        >
                          {logoUploading ? "Uploading…" : "Choose File"}
                        </button>
                        {logoUploading && <span className="text-xs text-gray-500">Uploading to S3…</span>}
                        {logoUrl && !logoUploading && (
                          <span className="text-xs text-green-600 font-medium">Uploaded</span>
                        )}
                      </div>
                      {logoPreview && (
                        <div className="mt-2">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={logoPreview}
                            alt="Logo preview"
                            className="h-14 w-14 rounded-lg object-cover border border-gray-200"
                          />
                        </div>
                      )}
                      {logoError && <p className="text-xs text-red-600">{logoError}</p>}
                      <p className="text-xs text-gray-400">JPEG, PNG, GIF, WebP or SVG — max 5 MB</p>
                    </div>
                  )}

                  {/* URL mode */}
                  {logoMode === "url" && (
                    <div className="space-y-2">
                      <input
                        type="url"
                        value={logoUrl}
                        onChange={(e) => setLogoUrl(e.target.value)}
                        placeholder="https://example.com/logo.png"
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                                   focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                      />
                      {logoUrl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={logoUrl}
                          alt="Logo preview"
                          onError={(e) => (e.currentTarget.style.display = "none")}
                          className="h-14 w-14 rounded-lg object-cover border border-gray-200 mt-1"
                        />
                      )}
                    </div>
                  )}
                </div>

                {/* Brand Color */}
                <div>
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={colorEnabled}
                      onChange={(e) => setColorEnabled(e.target.checked)}
                      className="w-4 h-4 accent-brand-500"
                    />
                    <span className="text-sm font-medium text-gray-700">Set Brand Color</span>
                  </label>
                  {colorEnabled && (
                    <div className="flex items-center gap-3 mt-2">
                      <input
                        type="color"
                        value={colorCode}
                        onChange={(e) => setColorCode(e.target.value)}
                        className="w-10 h-10 rounded-lg cursor-pointer border border-gray-300 p-0.5"
                        aria-label="Brand color picker"
                      />
                      <span className="text-sm font-mono text-gray-700">{colorCode}</span>
                      <span
                        className="w-8 h-8 rounded-full border border-gray-200"
                        style={{ backgroundColor: colorCode }}
                        aria-hidden="true"
                      />
                    </div>
                  )}
                </div>

              </div>
            </section>

            {/* Divider */}
            <hr className="border-gray-100" />

            {/* ══════════════════════════════════════════════════════════════
                SECTION 4 — Subscription
            ══════════════════════════════════════════════════════════════ */}
            <section>
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3">
                Subscription <span className="text-gray-400 font-normal normal-case text-xs">(optional)</span>
              </h3>
              <div>
                <label htmlFor="t-plan" className="block text-sm font-medium text-gray-700 mb-1">
                  Pricing Plan
                </label>
                <select
                  id="t-plan"
                  value={planId}
                  onChange={(e) => setPlanId(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                             focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent bg-white"
                >
                  <option value="">— No plan (assign later) —</option>
                  {plans.map((plan) => (
                    <option key={plan.id} value={plan.id}>
                      {plan.name} — {formatPrice(plan.price, plan.currency)}/mo
                    </option>
                  ))}
                </select>
              </div>
            </section>

            {/* Error */}
            {error && (
              <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">
                {error}
              </p>
            )}

            {/* Actions */}
            <div className="flex justify-end gap-3 pt-1 pb-1">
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
                disabled={!canSubmit}
                className="px-4 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg
                           hover:bg-brand-600 transition disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? "Creating…" : "Create Tenant"}
              </button>
            </div>

          </form>
        </div>

      </div>
    </div>
  );
}
