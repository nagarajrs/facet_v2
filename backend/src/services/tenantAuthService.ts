/**
 * src/services/tenantAuthService.ts
 *
 * Authentication and identity services for tenant portal users.
 *
 * Tenant identification is domain-based by default: the domain portion of
 * the user's email (e.g. "argofacade.com") is matched against the `domain`
 * column in the tenants table. Tenants on a shared free-mail provider
 * (tenants.isFreeMailDomain = true, domain = NULL — see config/freeMailDomains.ts)
 * can't be disambiguated this way, so callers may additionally pass a
 * workspace slug, which resolveTenantForLogin() uses instead.
 */

import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { eq, and } from "drizzle-orm";
import { db } from "../config/database";
import { tenants, tenantUsers, roles, passwordResetTokens } from "../db/schema";
import { AppError } from "../middleware/errorHandler";
import { env } from "../config/env";
import { TenantJwtPayload } from "../types";
import { sendPasswordResetEmail } from "./notificationService";

const SALT_ROUNDS = 10;
const RESET_TOKEN_EXPIRY_MS = 60 * 60 * 1000; // 1 hour

// ── Tenant resolution ────────────────────────────────────────────────────────

const TENANT_LOGIN_FIELDS = {
  id: tenants.id,
  name: tenants.name,
  slug: tenants.slug,
  status: tenants.status,
  logo: tenants.logo,
  colorCode: tenants.colorCode,
} as const;

/**
 * Resolves the tenant a login/reset attempt belongs to. When a workspace
 * slug is provided (required for free-mail-domain tenants, since their
 * `domain` column is NULL — see config/freeMailDomains.ts), it takes
 * priority; otherwise falls back to the email-domain lookup.
 *
 * @param email        - User's login email.
 * @param workspaceSlug - Optional tenant slug, for free-mail-domain tenants.
 * @returns            The matched tenant row, or null if none.
 */
async function resolveTenantForLogin(email: string, workspaceSlug?: string) {
  if (workspaceSlug) {
    const [tenant] = await db
      .select(TENANT_LOGIN_FIELDS)
      .from(tenants)
      .where(eq(tenants.slug, workspaceSlug.toLowerCase().trim()))
      .limit(1);
    return tenant ?? null;
  }

  const domain = email.split("@")[1]?.toLowerCase().trim();
  if (!domain) {
    return null;
  }

  const [tenant] = await db
    .select(TENANT_LOGIN_FIELDS)
    .from(tenants)
    .where(eq(tenants.domain, domain))
    .limit(1);

  return tenant ?? null;
}

// ── Login ────────────────────────────────────────────────────────────────────

/**
 * Authenticates a tenant portal user with email + password.
 * The tenant is identified by extracting the domain from the email address,
 * unless a workspace slug is supplied (needed for tenants on a shared
 * free-mail provider, whose `domain` column is NULL).
 *
 * @param email    - User's login email (domain determines their tenant).
 * @param password - Plain-text password to verify against the bcrypt hash.
 * @param workspaceSlug - Optional tenant slug; required for free-mail-domain tenants.
 * @returns        JWT token, sanitised user object, and tenant branding info.
 * @throws         AppError 401 for any credential mismatch.
 * @throws         AppError 403 if the tenant or user account is inactive.
 */
export async function tenantLogin(
  email: string,
  password: string,
  workspaceSlug?: string
): Promise<{ token: string; user: object; tenant: object }> {
  const tenant = await resolveTenantForLogin(email, workspaceSlug);

  if (!tenant) {
    // Vague — do not reveal whether the domain/workspace is registered
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid credentials.");
  }

  // Allowlist, not a denylist — any status other than ACTIVE/TRIAL is blocked
  // by default, so SUSPENDED/INACTIVE/PENDING_DELETION/DELETED (and any future
  // status) are all covered without needing to remember to extend a denylist.
  if (tenant.status !== "ACTIVE" && tenant.status !== "TRIAL") {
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
      mustChangePassword: tenantUsers.mustChangePassword,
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

  // Invited clients (isActive=false, mustChangePassword=true) may log in once to
  // set a permanent password. All other inactive accounts are blocked.
  if (!user.isActive && !user.mustChangePassword) {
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

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const token = (jwt.sign as any)(jwtPayload, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN });

  return {
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      isAdmin: user.isAdmin,
      mustChangePassword: user.mustChangePassword,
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

// ── Tenant config by slug (public endpoint) ─────────────────────────────────

/**
 * Returns public branding information for a tenant matched by workspace
 * slug. Used by the login/forgot-password pages once a free-mail-domain
 * lookup by email has failed and the user has entered their workspace ID.
 *
 * @param slug - The tenant's slug (workspace ID).
 * @returns    Name, logo URL, colour code, slug, and domain.
 * @throws     AppError 404 if no tenant is registered for that slug.
 */
export async function getTenantConfigBySlug(slug: string): Promise<object> {
  const [tenant] = await db
    .select({
      name: tenants.name,
      slug: tenants.slug,
      logo: tenants.logo,
      colorCode: tenants.colorCode,
      domain: tenants.domain,
    })
    .from(tenants)
    .where(eq(tenants.slug, slug.toLowerCase().trim()))
    .limit(1);

  if (!tenant) {
    throw new AppError(
      404,
      "TENANT_NOT_FOUND",
      "No organisation found for this workspace ID."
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

// ── Password reset ────────────────────────────────────────────────────────────

/**
 * Requests a password reset for a tenant portal user. Resolves the tenant
 * the same way login does (domain, or workspace slug for free-mail-domain
 * tenants), then — only if a matching user is found — generates a
 * single-use, 1-hour token and emails it.
 *
 * Always resolves void, whether or not a matching tenant/user was found —
 * callers must return an identical generic response either way, so this
 * function carries no enumeration signal.
 *
 * @param email         - The email address requesting a reset.
 * @param workspaceSlug - Optional tenant slug; required for free-mail-domain tenants.
 */
export async function requestPasswordReset(
  email: string,
  workspaceSlug?: string
): Promise<void> {
  const tenant = await resolveTenantForLogin(email, workspaceSlug);
  if (!tenant) return;

  const [user] = await db
    .select({ id: tenantUsers.id, name: tenantUsers.name, email: tenantUsers.email })
    .from(tenantUsers)
    .where(
      and(
        eq(tenantUsers.tenantId, tenant.id),
        eq(tenantUsers.email, email.toLowerCase().trim())
      )
    )
    .limit(1);

  if (!user) return;

  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + RESET_TOKEN_EXPIRY_MS);

  await db.insert(passwordResetTokens).values({
    userId: user.id,
    token,
    expiresAt,
  });

  await sendPasswordResetEmail(user.email, user.name, token);
}

/**
 * Redeems a password reset token, setting a new password.
 * Does not touch `isActive` — an admin-deactivated employee can't
 * reactivate themselves by resetting a password they still remember.
 *
 * @param token       - The single-use token from the reset link.
 * @param newPassword - The new plain-text password to hash and store.
 * @throws            AppError 400 if the token is missing, expired, or already used.
 */
export async function resetPassword(
  token: string,
  newPassword: string
): Promise<void> {
  const [resetToken] = await db
    .select()
    .from(passwordResetTokens)
    .where(eq(passwordResetTokens.token, token))
    .limit(1);

  if (!resetToken || resetToken.usedAt || resetToken.expiresAt < new Date()) {
    throw new AppError(
      400,
      "INVALID_TOKEN",
      "This password reset link is invalid or has expired. Please request a new one."
    );
  }

  const hashedPassword = await bcrypt.hash(newPassword, SALT_ROUNDS);

  await db
    .update(tenantUsers)
    .set({ password: hashedPassword, mustChangePassword: false })
    .where(eq(tenantUsers.id, resetToken.userId));

  await db
    .update(passwordResetTokens)
    .set({ usedAt: new Date() })
    .where(eq(passwordResetTokens.id, resetToken.id));
}
