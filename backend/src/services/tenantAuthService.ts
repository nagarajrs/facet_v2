/**
 * src/services/tenantAuthService.ts
 *
 * Authentication and identity services for tenant portal users.
 *
 * Tenant identification is domain-based: the domain portion of the user's
 * email (e.g. "argofacade.com") is matched against the `domain` column in
 * the tenants table. This means a single tenant-app deployment serves all
 * tenants — no per-tenant env var or subdomain routing needed.
 */

import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { eq, and } from "drizzle-orm";
import { db } from "../config/database";
import { tenants, tenantUsers, roles } from "../db/schema";
import { AppError } from "../middleware/errorHandler";
import { env } from "../config/env";
import { TenantJwtPayload } from "../types";

// ── Login ────────────────────────────────────────────────────────────────────

/**
 * Authenticates a tenant portal user with email + password.
 * The tenant is identified by extracting the domain from the email address
 * and looking it up in the tenants table — no slug parameter needed.
 *
 * @param email    - User's login email (domain determines their tenant).
 * @param password - Plain-text password to verify against the bcrypt hash.
 * @returns        JWT token, sanitised user object, and tenant branding info.
 * @throws         AppError 401 for any credential mismatch.
 * @throws         AppError 403 if the tenant or user account is inactive.
 */
export async function tenantLogin(
  email: string,
  password: string
): Promise<{ token: string; user: object; tenant: object }> {
  // Extract domain from the email address
  const domain = email.split("@")[1]?.toLowerCase().trim();
  if (!domain) {
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid credentials.");
  }

  // Resolve tenant by email domain
  const [tenant] = await db
    .select({
      id: tenants.id,
      name: tenants.name,
      slug: tenants.slug,
      status: tenants.status,
      logo: tenants.logo,
      colorCode: tenants.colorCode,
    })
    .from(tenants)
    .where(eq(tenants.domain, domain))
    .limit(1);

  if (!tenant) {
    // Vague — do not reveal whether the domain is registered
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid credentials.");
  }

  if (tenant.status === "SUSPENDED" || tenant.status === "INACTIVE") {
    throw new AppError(
      403,
      "TENANT_INACTIVE",
      "Your organisation account is not active. Please contact your administrator."
    );
  }

  // Find user within this tenant — join roles to include role name in JWT
  const [user] = await db
    .select({
      id: tenantUsers.id,
      tenantId: tenantUsers.tenantId,
      name: tenantUsers.name,
      email: tenantUsers.email,
      password: tenantUsers.password,
      isAdmin: tenantUsers.isAdmin,
      isActive: tenantUsers.isActive,
      roleId: tenantUsers.roleId,
      roleName: roles.name,
    })
    .from(tenantUsers)
    .leftJoin(roles, eq(tenantUsers.roleId, roles.id))
    .where(
      and(
        eq(tenantUsers.tenantId, tenant.id),
        eq(tenantUsers.email, email.toLowerCase().trim())
      )
    )
    .limit(1);

  if (!user) {
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid credentials.");
  }

  if (!user.isActive) {
    throw new AppError(
      403,
      "USER_INACTIVE",
      "Your account is inactive. Please contact your administrator."
    );
  }

  const passwordMatch = await bcrypt.compare(password, user.password);
  if (!passwordMatch) {
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid credentials.");
  }

  const jwtPayload: TenantJwtPayload = {
    userId: user.id,
    tenantId: tenant.id,
    tenantSlug: tenant.slug,
    email: user.email,
    name: user.name,
    isAdmin: user.isAdmin,
    roleId: user.roleId ?? null,
    roleName: user.roleName ?? null,
  };

  const token = jwt.sign(jwtPayload, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as string,
  });

  return {
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      isAdmin: user.isAdmin,
      roleId: user.roleId ?? null,
      roleName: user.roleName ?? null,
    },
    // Branding returned so the frontend can cache it without an extra API call
    tenant: {
      name: tenant.name,
      slug: tenant.slug,
      logo: tenant.logo,
      colorCode: tenant.colorCode,
    },
  };
}

// ── Tenant config by domain (public endpoint) ────────────────────────────────

/**
 * Returns public branding information for a tenant matched by email domain.
 * Used by the login page to apply logo and colour palette as the user types.
 *
 * @param domain - Bare domain string (e.g. "argofacade.com").
 * @returns      Name, logo URL, colour code, slug, and domain.
 * @throws       AppError 404 if no tenant is registered for that domain.
 */
export async function getTenantConfigByDomain(domain: string): Promise<object> {
  const [tenant] = await db
    .select({
      name: tenants.name,
      slug: tenants.slug,
      logo: tenants.logo,
      colorCode: tenants.colorCode,
      domain: tenants.domain,
    })
    .from(tenants)
    .where(eq(tenants.domain, domain.toLowerCase().trim()))
    .limit(1);

  if (!tenant) {
    throw new AppError(
      404,
      "TENANT_NOT_FOUND",
      "No organisation found for this email domain."
    );
  }

  return tenant;
}

// ── Tenant users list (for dropdowns) ───────────────────────────────────────

/**
 * Returns all active users belonging to the authenticated tenant.
 * Used to populate dropdowns (e.g. Assigned PM on the project form).
 *
 * @param tenantId - The tenant's primary key from the JWT payload.
 * @returns        Array of { id, name, email } objects.
 */
export async function listTenantUsers(
  tenantId: string
): Promise<{ id: string; name: string; email: string }[]> {
  const rows = await db
    .select({
      id: tenantUsers.id,
      name: tenantUsers.name,
      email: tenantUsers.email,
    })
    .from(tenantUsers)
    .where(
      and(eq(tenantUsers.tenantId, tenantId), eq(tenantUsers.isActive, true))
    );

  return rows;
}
