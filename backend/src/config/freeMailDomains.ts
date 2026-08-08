/**
 * src/config/freeMailDomains.ts
 *
 * Curated denylist of shared free-mail providers. A firm registering with
 * one of these as their primary domain can't be uniquely identified by
 * domain alone (any number of unrelated firms could share "gmail.com") — see
 * tenants.isFreeMailDomain in schema.ts and tenantService.createTenant/
 * updateTenant, which branch on this to persist domain = NULL instead and
 * rely on the tenant's slug (workspace ID) for login resolution.
 *
 * This list is duplicated (not imported cross-app) in tenant-app's
 * src/lib/freeMailDomains.ts and frontend's AddTenantModal for client-side
 * progressive disclosure — it's public information that changes rarely, so
 * three small copies are cheaper than plumbing a shared package for this.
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
