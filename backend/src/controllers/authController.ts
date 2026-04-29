/**
 * src/controllers/authController.ts
 *
 * Route handler functions for admin authentication endpoints.
 *
 * Controllers are thin — they validate input, call the service layer,
 * and format the HTTP response. Business logic lives in authService.ts.
 */

import { Request, Response, NextFunction } from "express";
import { validationResult } from "express-validator";
import { loginAdmin, getAdminProfile } from "../services/authService";
import { AppError } from "../middleware/errorHandler";
import { AuthenticatedRequest, ApiSuccess } from "../types";

/**
 * POST /api/auth/login
 *
 * Authenticates an admin with email and password.
 * Returns a signed JWT and the admin's profile on success.
 *
 * @param req  - Request body must contain { email: string, password: string }.
 * @param res  - Returns ApiSuccess with { token, admin } on success.
 * @param next - Forwards validation errors and service errors to error handler.
 */
export async function login(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    // Reject if express-validator found any issues with the request body
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return next(
        new AppError(400, "VALIDATION_ERROR", errors.array()[0].msg as string)
      );
    }

    const { email, password } = req.body as { email: string; password: string };

    // Delegate credential verification and token generation to the service
    const result = await loginAdmin(email, password);

    const response: ApiSuccess<typeof result> = {
      success: true,
      data: result,
      message: "Login successful.",
    };

    res.status(200).json(response);
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/auth/me
 *
 * Returns the authenticated admin's profile.
 * Used by the frontend to populate the user context on page load
 * and to verify that a stored token is still valid.
 *
 * Requires: Authorization: Bearer <token>
 *
 * @param req  - Must pass through requireAuth middleware first.
 * @param res  - Returns ApiSuccess with the admin profile.
 * @param next - Forwards errors to the global error handler.
 */
export async function getMe(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const profile = await getAdminProfile(req.admin.adminId);

    const response: ApiSuccess<typeof profile> = {
      success: true,
      data: profile,
      message: "Profile retrieved.",
    };

    res.status(200).json(response);
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/auth/logout
 *
 * Stateless logout endpoint.
 *
 * Because JWTs are stateless, the server cannot invalidate a token.
 * The frontend is responsible for discarding the token from storage.
 * This endpoint exists as a conventional hook for future server-side
 * session tracking (e.g. token blocklist on Redis).
 *
 * @param req  - No body required.
 * @param res  - Returns a 200 success acknowledgement.
 * @param next - Unused; included for Express signature consistency.
 */
export async function logout(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const response: ApiSuccess<null> = {
      success: true,
      data: null,
      message: "Logged out successfully.",
    };

    res.status(200).json(response);
  } catch (error) {
    next(error);
  }
}
