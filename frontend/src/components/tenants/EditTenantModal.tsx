/**
 * src/components/tenants/EditTenantModal.tsx
 *
 * Modal for editing an existing tenant's details.
 *
 * Editable sections:
 *   1. Firm Details  — name (req), email (req), domain (req), phone, address
 *   2. Branding      — logo (keep current / upload new / use URL / remove), brand color
 *   3. Subscription  — pricing plan assignment
 *
 * The Tenant Administrator block is intentionally absent — the admin user
 * created at onboarding is managed separately and their password is not
 * changed from this form.
 *
 * Calls PUT /api/tenants/:id.
 */

"use client";

import { useState, useEffect, FormEvent, ChangeEvent, useRef } from "react";
import Image from "next/image";
import api from "@/lib/api";
import { formatPrice } from "@/lib/utils";
import {
  ApiSuccess,
  Tenant,
  PricingPlan,
  UpdateTenantPayload,
  UploadLogoResponse,
} from "@/types";

type LogoMode = "keep" | "upload" | "url" | "none";

interface EditTenantModalProps {
  tenant: Tenant;
  plans: PricingPlan[];
  onSuccess: () => void;
  onClose: () => void;
}

export default function EditTenantModal({
  tenant,
  plans,
  onSuccess,
  onClose,
}: EditTenantModalProps) {

  // ── Admin account (pre-fetched on mount) ─────────────────────────────────
  const [adminName, setAdminName]         = useState("");
  const [adminEmail, setAdminEmail]       = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [adminConfirm, setAdminConfirm]   = useState("");
  const [adminLoading, setAdminLoading]   = useState(true);

  useEffect(() => {
    api.get<{ success: boolean; data: { id: string; name: string; email: string } }>(
      `/tenants/${tenant.id}/admin`
    ).then((res) => {
      if (res.data.success) {
        setAdminName(res.data.data.name);
        setAdminEmail(res.data.data.email);
      }
    }).finally(() => setAdminLoading(false));
  }, [tenant.id]);

  // ── Section 1: Firm Details ───────────────────────────────────────────────
  const [name, setName]       = useState(tenant.name);
  const [email, setEmail]     = useState(tenant.email);
  const [domain, setDomain]   = useState(tenant.domain ?? "");
  const [phone, setPhone]     = useState(tenant.phone ?? "");
  const [address, setAddress] = useState(tenant.address ?? "");

  // ── Section 2: Branding ───────────────────────────────────────────────────
  // Start in "keep" mode if tenant already has a logo, otherwise "none".
  const [logoMode, setLogoMode] = useState<LogoMode>(
    tenant.logo ? "keep" : "none"
  );
  // For "url" mode: the URL value; initialised with existing URL.
  const [logoUrl, setLogoUrl] = useState(tenant.logo ?? "");
  // Object URL for in-browser preview when uploading a new file.
  const [logoPreview, setLogoPreview] = useState("");
  const [logoUploading, setLogoUploading] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [colorEnabled, setColorEnabled] = useState(!!tenant.colorCode);
  const [colorCode, setColorCode]       = useState(tenant.colorCode ?? "#4F46E5");

  // ── Section 3: Subscription ───────────────────────────────────────────────
  const [planId, setPlanId] = useState(tenant.planId ?? "");

  // ── Form-level state ──────────────────────────────────────────────────────
  const [error, setError]     = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // ── Logo mode helpers ──────────────────────────────────────────────────────

  function handleLogoModeChange(mode: LogoMode): void {
    setLogoMode(mode);
    setLogoError(null);
    if (logoPreview) {
      URL.revokeObjectURL(logoPreview);
      setLogoPreview("");
    }
    // When switching to URL mode, pre-fill with existing URL so admin doesn't
    // have to re-type it if they just want to tweak something.
    if (mode === "url") setLogoUrl(tenant.logo ?? "");
    if (mode === "upload") setLogoUrl("");
  }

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

  /** Resolves the final logo value to send in the payload. */
  function resolvedLogoValue(): string | null {
    if (logoMode === "none") return null;
    if (logoMode === "keep") return tenant.logo ?? null;
    if (logoMode === "url")  return logoUrl.trim() || null;
    if (logoMode === "upload") return logoUrl || null; // populated after S3 upload
    return null;
  }

  // ── Submit ────────────────────────────────────────────────────────────────

  async function handleSubmit(e: FormEvent<HTMLFormElement>): Promise<void> {
    e.preventDefault();
    setError(null);

    if (logoUploading) {
      setError("Please wait for the logo upload to complete.");
      return;
    }

    if (adminPassword && adminPassword.length < 8) {
      setError("New password must be at least 8 characters.");
      return;
    }

    if (adminPassword && adminPassword !== adminConfirm) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);

    const payload: UpdateTenantPayload = {
      name:    name.trim(),
      email:   email.trim(),
      domain:  domain.trim(),
      phone:   phone.trim()   || undefined,
      address: address.trim() || undefined,
      logo:    resolvedLogoValue(),
      colorCode: colorEnabled ? colorCode : null,
      planId:    planId || null,
      adminUser: {
        name:     adminName.trim() || undefined,
        email:    adminEmail.trim() || undefined,
        password: adminPassword || undefined,
      },
    };

    try {
      await api.put<ApiSuccess<Tenant>>(`/tenants/${tenant.id}`, payload);
      onSuccess();
    } catch (err: unknown) {
      const axiosErr = err as { response?: { data?: { error?: { message?: string } } } };
      setError(
        axiosErr.response?.data?.error?.message ?? "Failed to update tenant."
      );
    } finally {
      setLoading(false);
    }
  }

  const canSubmit =
    !loading &&
    !logoUploading &&
    name.trim() &&
    email.trim() &&
    domain.trim();

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div
      className="fixed inset-0 bg-black/50 z-40 flex items-center justify-center p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg z-50 flex flex-col max-h-[92vh]">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 flex-shrink-0">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Edit Tenant</h2>
            <p className="text-xs text-gray-400 mt-0.5">{tenant.slug}</p>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition"
            aria-label="Close"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Scrollable form body */}
        <div className="overflow-y-auto flex-1">
          <form onSubmit={handleSubmit} className="px-6 py-5 space-y-6">

            {/* ══ SECTION 1 — Firm Details ══════════════════════════════════ */}
            <section>
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3">
                Firm Details
              </h3>
              <div className="space-y-3">

                <div>
                  <label htmlFor="e-name" className="block text-sm font-medium text-gray-700 mb-1">
                    Firm Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="e-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                               focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                  />
                </div>

                <div>
                  <label htmlFor="e-email" className="block text-sm font-medium text-gray-700 mb-1">
                    Contact Email <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="e-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                               focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                  />
                </div>

                <div>
                  <label htmlFor="e-domain" className="block text-sm font-medium text-gray-700 mb-1">
                    Domain <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="e-domain"
                    type="text"
                    required
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                    placeholder="acmearchitects.com"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                               focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                  />
                </div>

                <div>
                  <label htmlFor="e-phone" className="block text-sm font-medium text-gray-700 mb-1">
                    Phone <span className="text-gray-400 font-normal">(optional)</span>
                  </label>
                  <input
                    id="e-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                               focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                  />
                </div>

                <div>
                  <label htmlFor="e-address" className="block text-sm font-medium text-gray-700 mb-1">
                    Address <span className="text-gray-400 font-normal">(optional)</span>
                  </label>
                  <textarea
                    id="e-address"
                    rows={2}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                               focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent resize-none"
                  />
                </div>

              </div>
            </section>

            <hr className="border-gray-100" />

            {/* ══ SECTION 2 — Admin Account ════════════════════════════════ */}
            <section>
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3">
                Admin Account
              </h3>

              {adminLoading ? (
                <p className="text-sm text-gray-400">Loading admin details…</p>
              ) : (
                <div className="space-y-3">

                  <div>
                    <label htmlFor="e-admin-name" className="block text-sm font-medium text-gray-700 mb-1">
                      Admin Name
                    </label>
                    <input
                      id="e-admin-name"
                      type="text"
                      value={adminName}
                      onChange={(e) => setAdminName(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                                 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                    />
                  </div>

                  <div>
                    <label htmlFor="e-admin-email" className="block text-sm font-medium text-gray-700 mb-1">
                      Admin Email
                    </label>
                    <input
                      id="e-admin-email"
                      type="email"
                      value={adminEmail}
                      onChange={(e) => setAdminEmail(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                                 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                    />
                  </div>

                  <div>
                    <label htmlFor="e-admin-pw" className="block text-sm font-medium text-gray-700 mb-1">
                      New Password{" "}
                      <span className="text-gray-400 font-normal">(leave blank to keep current)</span>
                    </label>
                    <input
                      id="e-admin-pw"
                      type="password"
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="Min. 8 characters"
                      autoComplete="new-password"
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                                 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                    />
                  </div>

                  {adminPassword && (
                    <div>
                      <label htmlFor="e-admin-pw-confirm" className="block text-sm font-medium text-gray-700 mb-1">
                        Confirm New Password
                      </label>
                      <input
                        id="e-admin-pw-confirm"
                        type="password"
                        value={adminConfirm}
                        onChange={(e) => setAdminConfirm(e.target.value)}
                        placeholder="Re-enter new password"
                        autoComplete="new-password"
                        className={`w-full px-3 py-2 border rounded-lg text-sm
                                   focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent
                                   ${adminConfirm && adminConfirm !== adminPassword
                                     ? "border-red-400 bg-red-50"
                                     : "border-gray-300"}`}
                      />
                      {adminConfirm && adminConfirm !== adminPassword && (
                        <p className="text-xs text-red-500 mt-1">Passwords do not match.</p>
                      )}
                    </div>
                  )}

                </div>
              )}
            </section>

            <hr className="border-gray-100" />

            {/* ══ SECTION 4 — Branding ══════════════════════════════════════ */}
            <section>
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3">
                Branding <span className="text-gray-400 font-normal normal-case text-xs">(optional)</span>
              </h3>
              <div className="space-y-4">

                {/* Logo */}
                <div>
                  <p className="text-sm font-medium text-gray-700 mb-2">Logo</p>

                  {/* Mode tab strip — "Keep" only shown if tenant already has a logo */}
                  <div className="flex rounded-lg border border-gray-300 overflow-hidden text-sm mb-3">
                    {(tenant.logo ? (["keep", "upload", "url", "none"] as LogoMode[]) : (["upload", "url", "none"] as LogoMode[])).map((mode) => {
                      const label =
                        mode === "keep"   ? "Keep Current" :
                        mode === "upload" ? "Upload New"   :
                        mode === "url"    ? "Use URL"      :
                                           "Remove";
                      return (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => handleLogoModeChange(mode)}
                          className={`flex-1 py-2 text-center transition font-medium
                            ${logoMode === mode
                              ? mode === "none"
                                ? "bg-red-500 text-white"
                                : "bg-brand-500 text-white"
                              : "text-gray-600 hover:bg-gray-50"
                            }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Keep current — show existing logo preview */}
                  {logoMode === "keep" && tenant.logo && (
                    <div className="flex items-center gap-3">
                      <div className="relative w-14 h-14 rounded-lg overflow-hidden border border-gray-200">
                        <Image
                          src={tenant.logo}
                          alt="Current logo"
                          fill
                          sizes="56px"
                          className="object-cover"
                          unoptimized
                        />
                      </div>
                      <p className="text-xs text-gray-400">Current logo will be kept.</p>
                    </div>
                  )}

                  {/* Upload new file */}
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

                  {/* Enter / edit URL */}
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

                  {/* Remove — just a confirmation notice */}
                  {logoMode === "none" && (
                    <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                      The current logo will be removed when you save.
                    </p>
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
                    <span className="text-sm font-medium text-gray-700">Brand Color</span>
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

            <hr className="border-gray-100" />

            {/* ══ SECTION 5 — Subscription ══════════════════════════════════ */}
            <section>
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3">
                Subscription <span className="text-gray-400 font-normal normal-case text-xs">(optional)</span>
              </h3>
              <div>
                <label htmlFor="e-plan" className="block text-sm font-medium text-gray-700 mb-1">
                  Pricing Plan
                </label>
                <select
                  id="e-plan"
                  value={planId}
                  onChange={(e) => setPlanId(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                             focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent bg-white"
                >
                  <option value="">— No plan —</option>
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
                {loading ? "Saving…" : "Save Changes"}
              </button>
            </div>

          </form>
        </div>
      </div>
    </div>
  );
}
