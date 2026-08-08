"use client";

/**
 * src/app/forgot-password/page.tsx
 *
 * Requests a password reset link. Mirrors the login page's free-mail-domain
 * progressive disclosure: if the email's domain can't be resolved to a
 * tenant automatically, a Workspace ID field appears (pre-fillable via
 * ?workspace=, same as /login).
 *
 * Always shows the same generic success message, regardless of whether the
 * email matched an account — the backend carries no enumeration signal and
 * this page must not introduce one either.
 */

import { useState, FormEvent, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { authApi, tenantApi } from "@/lib/api";
import { useTenant } from "@/context/TenantContext";
import { Loader2, Mail } from "lucide-react";
import { isFreeMailDomain } from "@/lib/freeMailDomains";
import type { TenantConfig } from "@/types";

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ForgotPasswordForm />
    </Suspense>
  );
}

function ForgotPasswordForm() {
  const searchParams = useSearchParams();
  const { config, setConfig } = useTenant();

  const initialWorkspace = searchParams.get("workspace")?.trim() ?? "";

  const [email, setEmail] = useState("");
  const [workspace, setWorkspace] = useState(initialWorkspace);
  const [showWorkspaceField, setShowWorkspaceField] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  async function handleEmailBlur() {
    const domain = email.trim().split("@")[1]?.toLowerCase();
    if (!domain) return;

    const res = await tenantApi.getConfigByDomain(domain);
    if (res.success) {
      setConfig(res.data as TenantConfig);
      setShowWorkspaceField(false);
      return;
    }

    if (!initialWorkspace && isFreeMailDomain(domain)) {
      setShowWorkspaceField(true);
    }
  }

  async function handleWorkspaceBlur() {
    const slug = workspace.trim();
    if (!slug) return;

    const res = await tenantApi.getConfigBySlug(slug);
    if (res.success) {
      setConfig(res.data as TenantConfig);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      await authApi.forgotPassword(email.trim(), workspace.trim() || undefined);
      // Always show the generic message, whether or not the API reported success.
      setSubmitted(true);
    } catch {
      setError("Unable to connect to the server. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <div className="w-full max-w-md">
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-8">
          <div className="flex flex-col items-center mb-8">
            <div
              className="w-12 h-12 rounded-xl flex items-center justify-center text-white mb-4"
              style={{ backgroundColor: "var(--color-primary)" }}
            >
              <Mail className="w-5 h-5" />
            </div>
            <h1 className="text-xl font-semibold text-gray-900">Reset your password</h1>
            <p className="text-sm text-gray-500 mt-1 text-center">
              Enter your {config.name} email address and we&apos;ll send you a reset link.
            </p>
          </div>

          {submitted ? (
            <div className="rounded-lg bg-green-50 border border-green-200 px-4 py-3 text-sm text-green-700">
              If an account exists for this email, a password reset link has been sent.
              Check your inbox — the link expires in 1 hour.
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                  {error}
                </div>
              )}

              <div>
                <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-1">
                  Email address
                </label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  onBlur={handleEmailBlur}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:border-transparent transition"
                  placeholder="you@company.com"
                />
              </div>

              {showWorkspaceField && !initialWorkspace && (
                <div>
                  <label htmlFor="workspace" className="block text-sm font-medium text-gray-700 mb-1">
                    Workspace ID
                  </label>
                  <input
                    id="workspace"
                    type="text"
                    autoComplete="off"
                    required
                    value={workspace}
                    onChange={(e) => setWorkspace(e.target.value)}
                    onBlur={handleWorkspaceBlur}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:border-transparent transition"
                    placeholder="your-company"
                  />
                  <p className="mt-1 text-xs text-gray-400">
                    We couldn&apos;t match your email to an organisation automatically.
                    Ask your administrator for your workspace ID.
                  </p>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white transition disabled:opacity-60"
                style={{ backgroundColor: "var(--color-primary)" }}
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                {loading ? "Sending…" : "Send reset link"}
              </button>
            </form>
          )}

          <p className="mt-6 text-center text-xs text-gray-400">
            <Link href="/login" className="text-gray-500 hover:underline">
              Back to sign in
            </Link>
          </p>
        </div>

        <p className="mt-6 text-center text-xs text-gray-400">
          Powered by <span className="font-medium text-gray-500">Archline</span> — Xovo Systems
        </p>
      </div>
    </div>
  );
}
