/**
 * src/app/login/page.tsx
 *
 * Admin login page.
 * Renders a centred login form. On successful authentication, stores the JWT
 * and admin profile in cookies then redirects to /dashboard.
 */

"use client";

import { useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import api from "@/lib/api";
import { setToken, setAdminProfile } from "@/lib/auth";
import { ApiSuccess, LoginResponse } from "@/types";

/**
 * LoginPage component.
 *
 * Manages local form state (email, password, error, loading) and submits
 * credentials to POST /api/auth/login. On success, the JWT and admin profile
 * are persisted to cookies before the router pushes to /dashboard.
 */
export default function LoginPage() {
  /** Admin's email address — controlled input value. */
  const [email, setEmail] = useState("");

  /** Admin's plain-text password — controlled input value. */
  const [password, setPassword] = useState("");

  /** Error message displayed below the form on failed login attempts. */
  const [error, setError] = useState<string | null>(null);

  /** True while the login request is in flight — disables the submit button. */
  const [loading, setLoading] = useState(false);

  /** Next.js router used to redirect after successful login. */
  const router = useRouter();

  /**
   * Handles the login form submission.
   * Prevents the default browser form submit, calls the API, and handles both
   * success and error cases.
   *
   * @param e - The React form submit event.
   */
  async function handleSubmit(e: FormEvent<HTMLFormElement>): Promise<void> {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const response = await api.post<ApiSuccess<LoginResponse>>(
        "/auth/login",
        { email, password }
      );

      const { token, admin } = response.data.data;

      // Persist auth state to cookies for middleware and API interceptor
      setToken(token);
      setAdminProfile(admin);

      // Redirect into the dashboard
      router.push("/dashboard");
    } catch (err: unknown) {
      // Extract error message from the API response envelope if available
      const axiosErr = err as { response?: { data?: { error?: { message?: string } } } };
      const message =
        axiosErr.response?.data?.error?.message ??
        "Login failed. Please check your credentials and try again.";
      setError(message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-surface-900 flex items-center justify-center px-4">
      {/* Login card */}
      <div className="w-full max-w-md">

        {/* Branding */}
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-white tracking-tight">Archline</h1>
          <p className="text-surface-200 mt-1 text-sm">Xovo Systems · Admin Console</p>
        </div>

        {/* Form card */}
        <div className="bg-white rounded-2xl shadow-2xl p-8">
          <h2 className="text-xl font-semibold text-gray-900 mb-6">Sign in to your account</h2>

          <form onSubmit={handleSubmit} className="space-y-5" noValidate>

            {/* Email field */}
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
                disabled={loading}
                placeholder="admin@xovosystems.com"
                className="w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm
                           focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent
                           disabled:bg-gray-50 disabled:text-gray-400 transition"
              />
            </div>

            {/* Password field */}
            <div>
              <label
                htmlFor="password"
                className="block text-sm font-medium text-gray-700 mb-1"
              >
                Password
              </label>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={loading}
                placeholder="••••••••"
                className="w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm
                           focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent
                           disabled:bg-gray-50 disabled:text-gray-400 transition"
              />
            </div>

            {/* Error message */}
            {error && (
              <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">
                {error}
              </p>
            )}

            {/* Submit button */}
            <button
              type="submit"
              disabled={loading || !email || !password}
              className="w-full bg-brand-500 hover:bg-brand-600 text-white font-semibold
                         py-2.5 px-4 rounded-lg text-sm transition
                         disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? "Signing in…" : "Sign in"}
            </button>

          </form>

          {/* SSO notice */}
          <p className="mt-6 text-xs text-center text-gray-400">
            SSO login via Xovo Systems coming soon.
          </p>
        </div>

      </div>

      {/* Xovo Systems watermark — bottom right */}
      <span className="fixed bottom-3 right-4 text-xs text-gray-500 opacity-50 select-none">
        Xovo Systems
      </span>
    </div>
  );
}
