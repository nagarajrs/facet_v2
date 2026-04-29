/**
 * src/middleware/tenantAuth.ts
 *
 * JWT authentication middleware for tenant portal routes.
 *
 * Reads the Bearer token from the Authorization header, verifies it, and
 * attaches the decoded TenantJwtPayload to req.tenantUser. This is separate
 * from the admin requireAuth middleware — tenant tokens carry different
 * payloads and represent different user types.
 */

import { Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { AppError } from "./errorHandler";
import { AuthenticatedRequest, TenantJwtPayload } from "../types";

/**
 * Enforces JWT authentication for tenant portal endpoints.
 *
 * Extracts and verifies the `Authorization: Bearer <token>` header.
 * On success, attaches the decoded payload to `req.tenantUser`.
 */
export function requireTenantAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return next(
      new AppError(
        401,
        "MISSING_TOKEN",
        "Authentication token is required. Provide it as: Authorization: Bearer <token>"
      )
    );
  }

  const token = authHeader.slice(7);

  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as TenantJwtPayload;
    req.tenantUser = decoded;
    next();
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      return next(
        new AppError(
          401,
          "TOKEN_EXPIRED",
          "Your session has expired. Please log in again."
        )
      );
    }
    return next(
      new AppError(
        401,
        "INVALID_TOKEN",
        "The provided authentication token is invalid."
      )
    );
  }
}

/**
 * Requires the authenticated tenant user to be a tenant admin (isAdmin = true).
 * Apply after requireTenantAuth so req.tenantUser is guaranteed to be present.
 * Used to protect actions like creating projects.
 */
export function requireTenantAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.tenantUser?.isAdmin) {
    return next(
      new AppError(
        403,
        "FORBIDDEN",
        "Only tenant administrators can perform this action."
      )
    );
  }
  next();
}

/**
 * Requires the user to be a tenant admin OR have the "Project Manager" role.
 * Apply after requireTenantAuth.
 * Used to protect task create/edit/delete actions.
 */
export function requireAdminOrPM(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const { isAdmin, roleName } = req.tenantUser;
  if (!isAdmin && roleName !== "Project Manager") {
    return next(
      new AppError(
        403,
        "FORBIDDEN",
        "Only tenant administrators or Project Managers can perform this action."
      )
    );
  }
  next();
}

/**
 * Requires the user to be a tenant admin OR have the "HR Manager" role.
 * Apply after requireTenantAuth.
 * Used to protect employee create/edit/deactivate actions.
 */
export function requireAdminOrHR(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const { isAdmin, roleName } = req.tenantUser;
  if (!isAdmin && roleName !== "HR Manager") {
    return next(
      new AppError(
        403,
        "FORBIDDEN",
        "Only tenant administrators or HR Managers can perform this action."
      )
    );
  }
  next();
}
