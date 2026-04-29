/**
 * src/middleware/auth.ts
 *
 * JWT authentication middleware for protected admin routes.
 *
 * Reads the Bearer token from the Authorization header, verifies it against
 * the JWT_SECRET, and attaches the decoded payload to `req.admin` so that
 * downstream controllers can access the authenticated admin's identity.
 *
 * Usage:
 *   router.get("/protected", requireAuth, myController);
 */

import { Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { AppError } from "./errorHandler";
import { AuthenticatedRequest, JwtPayload } from "../types";

/**
 * Express middleware that enforces JWT authentication.
 *
 * Reads the `Authorization: Bearer <token>` header from the incoming request.
 * If the token is absent, malformed, or expired, a 401 Unauthorized error is
 * forwarded to the global error handler.
 *
 * On success, attaches the decoded `JwtPayload` to `req.admin` for use in
 * controllers and subsequent middleware.
 *
 * @param req  - Incoming request (cast to AuthenticatedRequest after verification).
 * @param res  - Express response (unused; errors are forwarded via next).
 * @param next - Calls the next middleware or route handler on success.
 */
export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  // Extract the Authorization header value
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

  // Isolate the token string (strip "Bearer " prefix)
  const token = authHeader.slice(7);

  try {
    // Verify signature and expiry — throws if invalid
    const decoded = jwt.verify(token, env.JWT_SECRET) as JwtPayload;

    // Attach verified payload so controllers know who is making the request
    req.admin = decoded;

    next();
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      return next(
        new AppError(401, "TOKEN_EXPIRED", "Your session has expired. Please log in again.")
      );
    }
    return next(
      new AppError(401, "INVALID_TOKEN", "The provided authentication token is invalid.")
    );
  }
}
