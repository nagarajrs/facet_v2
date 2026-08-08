/**
 * src/controllers/tenantAuthController.ts
 *
 * Request handlers for tenant portal authentication and identity endpoints.
 *
 * Routes handled:
 *   POST /api/tenant/auth/login              – Authenticate a tenant user
 *   POST /api/tenant/auth/forgot-password    – Request a password reset link
 *   POST /api/tenant/auth/reset-password     – Redeem a reset token, set new password
 *   GET  /api/tenant/config/by-domain/:domain – Public branding config by email domain
 *   GET  /api/tenant/config/by-slug/:slug     – Public branding config by workspace slug
 *   GET  /api/tenant/users                   – List tenant users for dropdowns (protected)
 */

import { Request, Response, NextFunction } from "express";
import { validationResult } from "express-validator";
import {
  tenantLogin,
  getTenantConfigByDomain,
  getTenantConfigBySlug,
  listTenantUsers,
  requestPasswordReset,
  resetPassword as resetPasswordService,
} from "../services/tenantAuthService";
import { completeFirstLogin as completeFirstLoginService, markInvitationAccepted } from "../services/clientInviteService";
import { AppError } from "../middleware/errorHandler";
import { AuthenticatedRequest } from "../types";

/**
 * POST /api/tenant/auth/login
 *
 * Authenticates a tenant portal user. Tenant is resolved from the email domain.
 * Returns a JWT, the user record, and tenant branding on success.
 */
export async function login(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return next(
      new AppError(400, "VALIDATION_ERROR", errors.array()[0].msg as string)
    );
  }

  try {
    const { email, password, workspace } = req.body as {
      email: string;
      password: string;
      workspace?: string;
    };
    const result = await tenantLogin(email, password, workspace);
    res.status(200).json({
      success: true,
      data: result,
      message: "Login successful.",
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/tenant/config/by-domain/:domain
 *
 * Returns public branding information for the tenant registered to a domain.
 * No auth required — called before login to apply logo and colour palette
 * as the user types their email address.
 */
export async function configByDomain(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { domain } = req.params;
    const data = await getTenantConfigByDomain(domain);
    res.status(200).json({
      success: true,
      data,
      message: "Tenant configuration retrieved.",
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/tenant/config/by-slug/:slug
 *
 * Returns public branding information for the tenant registered to a
 * workspace slug. No auth required — used once a by-domain lookup fails
 * for a free-mail-domain tenant and the user supplies their workspace ID.
 */
export async function configBySlug(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { slug } = req.params;
    const data = await getTenantConfigBySlug(slug);
    res.status(200).json({
      success: true,
      data,
      message: "Tenant configuration retrieved.",
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/tenant/auth/forgot-password
 *
 * Requests a password reset link. Always returns the same generic success
 * message regardless of whether the email/workspace matched anything —
 * the response carries no signal that could be used to enumerate accounts.
 * Rate-limited (see middleware/rateLimiters.ts) since this is the one
 * endpoint here exposed to spam/enumeration risk.
 */
export async function forgotPassword(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return next(
      new AppError(400, "VALIDATION_ERROR", errors.array()[0].msg as string)
    );
  }

  try {
    const { email, workspace } = req.body as { email: string; workspace?: string };
    await requestPasswordReset(email, workspace);
    res.status(200).json({
      success: true,
      message: "If an account exists for this email, a password reset link has been sent.",
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/tenant/auth/reset-password
 *
 * Redeems a single-use password reset token and sets a new password.
 * No auth required — the token itself is the proof of authorization.
 */
export async function resetPassword(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return next(
      new AppError(400, "VALIDATION_ERROR", errors.array()[0].msg as string)
    );
  }

  try {
    const { token, newPassword } = req.body as { token: string; newPassword: string };
    await resetPasswordService(token, newPassword);
    res.status(200).json({
      success: true,
      message: "Password updated. You can now log in.",
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/tenant/auth/complete-first-login
 *
 * Sets a permanent password for an invited client on their first login.
 * Requires a valid tenant JWT (obtained with the temporary password at login).
 * Activates the account and marks the invitation as accepted.
 */
export async function completeFirstLogin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { userId, tenantId, tenantSlug } = req.tenantUser;
    const { newPassword } = req.body as { newPassword: string };

    if (!newPassword || newPassword.length < 8) {
      return next(new AppError(400, "VALIDATION_ERROR", "New password must be at least 8 characters."));
    }

    await completeFirstLoginService(tenantId, userId, newPassword);
    await markInvitationAccepted(tenantSlug, userId);

    res.status(200).json({ success: true, message: "Password updated. You can now log in." });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/tenant/users
 *
 * Returns all active users in the authenticated tenant.
 * Used to populate the Assigned PM dropdown on the project form.
 * Requires a valid tenant JWT.
 */
export async function users(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { tenantId } = req.tenantUser;
    const data = await listTenantUsers(tenantId);
    res.status(200).json({
      success: true,
      data,
      message: "Users retrieved.",
    });
  } catch (error) {
    next(error);
  }
}
