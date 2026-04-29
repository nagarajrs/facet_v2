/**
 * src/lib/auth.ts
 *
 * Client-side auth helpers for the tenant portal.
 * Stores the JWT, user record, and tenant branding config in cookies so
 * the Next.js middleware can read the token and all three survive a page refresh.
 */

import Cookies from "js-cookie";
import type { TenantUser, TenantConfig } from "@/types";

const TOKEN_KEY = "tenant_token";
const USER_KEY = "tenant_user";
const CONFIG_KEY = "tenant_config";

/** Persist auth state in cookies after a successful login. */
export function saveAuth(
  token: string,
  user: TenantUser,
  tenant: TenantConfig
): void {
  // 8-hour expiry (matches backend JWT_EXPIRES_IN default)
  const expires = new Date(Date.now() + 8 * 60 * 60 * 1000);
  const opts = { expires, sameSite: "strict" as const };

  Cookies.set(TOKEN_KEY, token, opts);
  Cookies.set(USER_KEY, JSON.stringify(user), opts);
  Cookies.set(CONFIG_KEY, JSON.stringify(tenant), opts);
}

/** Read only the JWT token string from cookies. */
export function getToken(): string | null {
  return Cookies.get(TOKEN_KEY) ?? null;
}

/** Read the logged-in user record from cookies. */
export function getStoredUser(): TenantUser | null {
  const raw = Cookies.get(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as TenantUser;
  } catch {
    return null;
  }
}

/** Read the stored tenant branding config from cookies. */
export function getStoredTenantConfig(): TenantConfig | null {
  const raw = Cookies.get(CONFIG_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as TenantConfig;
  } catch {
    return null;
  }
}

/** Remove all auth cookies (logout). */
export function clearAuth(): void {
  Cookies.remove(TOKEN_KEY);
  Cookies.remove(USER_KEY);
  Cookies.remove(CONFIG_KEY);
}

/** True if a token cookie is present (does not verify signature). */
export function isLoggedIn(): boolean {
  return !!Cookies.get(TOKEN_KEY);
}
