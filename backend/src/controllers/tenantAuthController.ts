/**
 * src/controllers/tenantAuthController.ts
 *
 * Request handlers for tenant portal authentication and identity endpoints.
 *
 * Routes handled:
 *   POST /api/tenant/auth/login              – Authenticate a tenant user
 *   GET  /api/tenant/config/by-domain/:domain – Public branding config by email domain
 *   GET  /api/tenant/users                   – List tenant users for dropdowns (protected)
 */

import { Request, Response, NextFunction } from "express";
import { validationResult } from "express-validator";
import {
  tenantLogin,
  getTenantConfigByDomain,
  listTenantUsers,
} from "../services/tenantAuthService";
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
    const { email, password } = req.body as {
      email: string;
      password: string;
    };
    const result = await tenantLogin(email, password);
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
