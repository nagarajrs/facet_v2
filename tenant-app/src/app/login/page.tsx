"use client";

/**
 * src/app/login/page.tsx
 *
 * Tenant portal login page.
 *
 * Tenant identification is email-domain-based — no slug or env var needed.
 * As the user finishes typing their email (on blur), the domain is extracted
 * and the tenant config is fetched to apply branding before they submit.
 *
 * Error codes mapped to user messages:
 *   INVALID_CREDENTIALS → generic wrong email/password message
 *   TENANT_INACTIVE      → org account suspended/inactive
 *   USER_INACTIVE        → user account disabled; contact admin
 */

import { useState, FormEvent } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { authApi, tenantApi } from "@/lib/api";
import { saveAuth } from "@/lib/auth";
import { useTenant } from "@/context/TenantContext";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import type { TenantConfig } from "@/types";

export default function LoginPage() {
  const router = useRouter();
  const { config, setConfig } = useTenant();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * On email field blur: extract the domain and fetch tenant branding.
   * If the domain is recognised the logo and primary colour update immediately.
   * Silently ignored if the domain is unknown — the login error handles that.
   */
  async function handleEmailBlur() {
    const domain = email.trim().split("@")[1];
    if (!domain) return;

    const res = await tenantApi.getConfigByDomain(domain);
    if (res.success) {
      setConfig(res.data as TenantConfig);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await authApi.login(email.trim(), password);

      if (!res.success) {
        const code = res.error?.code;
        if (code === "USER_INACTIVE" || code === "TENANT_INACTIVE") {
          setError(res.error.message);
        } else {
          setError("Invalid email or password. Please try again.");
        }
        return;
      }

      saveAuth(res.data.token, res.data.user, res.data.tenant as TenantConfig);
      router.push("/dashboard");
    } catch {
      setError("Unable to connect to the server. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <div className="w-full max-w-md">
        {/* Card */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-8">
          {/* Branding */}
          <div className="flex flex-col items-center mb-8">
            {config.logo ? (
              <Image
                src={config.logo}
                alt={config.name}
                width={120}
                height={48}
                className="object-contain mb-4"
                unoptimized
              />
            ) : (
              <div
                className="w-12 h-12 rounded-xl flex items-center justify-center text-white text-xl font-bold mb-4"
                style={{ backgroundColor: "var(--color-primary)" }}
              >
                {config.name.charAt(0).toUpperCase()}
              </div>
            )}
            <h1 className="text-xl font-semibold text-gray-900">
              Welcome to {config.name}
            </h1>
            <p className="text-sm text-gray-500 mt-1">
              Sign in to your workspace
            </p>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                {error}
                {error.toLowerCase().includes("contact") && (
                  <p className="mt-1 text-xs text-red-600">
                    Please reach out to your administrator for access.
                  </p>
                )}
              </div>
            )}

            <div>
              <label
                htmlFor="email"
                className="block text-sm font-medium text-gray-700 mb-1"
              >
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

            <div>
              <label
                htmlFor="password"
                className="block text-sm font-medium text-gray-700 mb-1"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2.5 pr-10 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:border-transparent transition"
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  tabIndex={-1}
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white transition disabled:opacity-60"
              style={{ backgroundColor: "var(--color-primary)" }}
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {loading ? "Signing in…" : "Sign in"}
            </button>
          </form>

          <p className="mt-6 text-center text-xs text-gray-400">
            Not an employee of {config.name}?{" "}
            <span className="text-gray-500">
              Contact your administrator for access.
            </span>
          </p>
        </div>

        <p className="mt-6 text-center text-xs text-gray-400">
          Powered by{" "}
          <span className="font-medium text-gray-500">Facet</span> —
          Xovo Systems
        </p>
      </div>
    </div>
  );
}
