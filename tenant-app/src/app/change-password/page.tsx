"use client";

/**
 * src/app/change-password/page.tsx
 *
 * First-login password change page for invited clients.
 * Reachable only when mustChangePassword=true is set in the tenant_user cookie
 * (middleware enforces this — logged-in users without the flag are sent to /dashboard).
 *
 * On success: clears auth cookies and redirects to /login with ?changed=1 so the
 * login page can show a success notice. The client must log in again with their
 * new password to receive a fresh JWT.
 */

import { useState, FormEvent } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { authApi } from "@/lib/api";
import { clearAuth } from "@/lib/auth";
import { useTenant } from "@/context/TenantContext";
import { Eye, EyeOff, Loader2, KeyRound } from "lucide-react";

export default function ChangePasswordPage() {
  const router = useRouter();
  const { config } = useTenant();

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const res = await authApi.completeFirstLogin(newPassword);
      if (!res.success) {
        setError(res.error?.message ?? "Something went wrong. Please try again.");
        return;
      }
      // Clear cookies — the backend has activated the account and issued no new token.
      // The client must log in again to receive a fresh JWT without mustChangePassword.
      clearAuth();
      router.push("/login?changed=1");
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
            <div className="flex items-center gap-2 mb-1">
              <KeyRound className="w-5 h-5 text-gray-400" />
              <h1 className="text-xl font-semibold text-gray-900">Set your password</h1>
            </div>
            <p className="text-sm text-gray-500 text-center">
              Choose a permanent password to activate your account.
            </p>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}

            <div>
              <label htmlFor="newPassword" className="block text-sm font-medium text-gray-700 mb-1">
                New password
              </label>
              <div className="relative">
                <input
                  id="newPassword"
                  type={showNew ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2.5 pr-10 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:border-transparent transition"
                  placeholder="At least 8 characters"
                />
                <button
                  type="button"
                  onClick={() => setShowNew((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  tabIndex={-1}
                >
                  {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="confirmPassword" className="block text-sm font-medium text-gray-700 mb-1">
                Confirm password
              </label>
              <div className="relative">
                <input
                  id="confirmPassword"
                  type={showConfirm ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2.5 pr-10 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:border-transparent transition"
                  placeholder="Re-enter your password"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  tabIndex={-1}
                >
                  {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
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
              {loading ? "Saving…" : "Set password & continue"}
            </button>
          </form>
        </div>

        <p className="mt-6 text-center text-xs text-gray-400">
          Powered by <span className="font-medium text-gray-500">Archline</span> — Xovo Systems
        </p>
      </div>
    </div>
  );
}
