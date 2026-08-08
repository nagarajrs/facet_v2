/**
 * src/lib/auth.ts
 *
 * Client-side authentication helpers.
 *
 * The JWT is stored in a browser cookie (not httpOnly — set by JavaScript)
 * so that Next.js middleware can read it server-side to protect routes.
 *
 * Cookie name: archline_admin_token
 * Cookie path: /  (accessible across the whole admin console)
 */

import Cookies from "js-cookie";
import { Admin } from "@/types";

/** Name of the cookie that stores the admin JWT. */
const TOKEN_COOKIE = "archline_admin_token";

/** Name of the cookie that stores a minimal admin profile for UI display. */
const ADMIN_COOKIE = "archline_admin_profile";

/** Cookie expiry in days — aligned with the backend's 8-hour JWT lifetime. */
const COOKIE_EXPIRY_DAYS = 1;

// ── Token ─────────────────────────────────────────────────────────────────────

/**
 * Saves the JWT to the browser cookie store.
 *
 * @param token - The JWT string returned by POST /api/auth/login.
 */
export function setToken(token: string): void {
  Cookies.set(TOKEN_COOKIE, token, {
    expires: COOKIE_EXPIRY_DAYS,
    sameSite: "Strict",   // Protect against CSRF
    secure: process.env.NODE_ENV === "production", // HTTPS only in production
  });
}

/**
 * Reads the JWT from the cookie store.
 *
 * @returns The JWT string, or undefined if not present / already expired.
 */
export function getToken(): string | undefined {
  return Cookies.get(TOKEN_COOKIE);
}

/**
 * Removes the JWT cookie, effectively ending the admin session client-side.
 */
export function clearToken(): void {
  Cookies.remove(TOKEN_COOKIE);
}

// ── Admin Profile ─────────────────────────────────────────────────────────────

/**
 * Persists the admin profile to a cookie for immediate UI access
 * (e.g. displaying the admin name in the header before the /me fetch resolves).
 *
 * @param admin - The sanitized admin object returned by the login endpoint.
 */
export function setAdminProfile(admin: Admin): void {
  Cookies.set(ADMIN_COOKIE, JSON.stringify(admin), {
    expires: COOKIE_EXPIRY_DAYS,
    sameSite: "Strict",
    secure: process.env.NODE_ENV === "production",
  });
}

/**
 * Reads the cached admin profile from the cookie store.
 *
 * @returns The Admin object, or null if not set or unparseable.
 */
export function getAdminProfile(): Admin | null {
  const raw = Cookies.get(ADMIN_COOKIE);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Admin;
  } catch {
    return null;
  }
}

/**
 * Removes the cached admin profile cookie.
 */
export function clearAdminProfile(): void {
  Cookies.remove(ADMIN_COOKIE);
}

// ── Session ───────────────────────────────────────────────────────────────────

/**
 * Clears all auth cookies, logging the admin out client-side.
 * Call this after a successful POST /api/auth/logout or on a 401 response.
 */
export function clearSession(): void {
  clearToken();
  clearAdminProfile();
}

/**
 * Returns true if the admin has a token cookie (does NOT verify the JWT).
 * Used by middleware for lightweight route guarding before the API call.
 */
export function isAuthenticated(): boolean {
  return Boolean(getToken());
}
