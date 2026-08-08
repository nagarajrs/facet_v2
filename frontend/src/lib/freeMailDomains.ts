/**
 * src/lib/freeMailDomains.ts
 *
 * Client-side copy of backend/src/config/freeMailDomains.ts. Used by
 * AddTenantModal to show an inline notice when the entered domain belongs
 * to a shared free-mail provider — the backend will persist that tenant's
 * domain as null and resolve its users' logins by workspace slug instead.
 *
 * Duplicated rather than imported (this monorepo doesn't share code between
 * the backend and the Next.js apps) — it's public information that changes
 * rarely, so a small duplicated list is cheaper than plumbing a shared package.
 */

export const FREE_MAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "yahoo.com",
  "icloud.com",
  "aol.com",
  "protonmail.com",
]);

export function isFreeMailDomain(domain: string): boolean {
  return FREE_MAIL_DOMAINS.has(domain.toLowerCase().trim());
}
