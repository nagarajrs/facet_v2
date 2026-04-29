/**
 * src/routes/auth.ts
 *
 * Express router for admin authentication endpoints.
 *
 * Public routes (no auth required):
 *   POST /api/auth/login   – Authenticate with email + password
 *   POST /api/auth/logout  – Stateless logout acknowledgement
 *
 * Protected routes (JWT required):
 *   GET  /api/auth/me      – Return current admin's profile
 */

import { Router } from "express";
import { body } from "express-validator";
import { login, logout, getMe } from "../controllers/authController";
import { requireAuth } from "../middleware/auth";
import { AuthenticatedRequest } from "../types";
import { Request, Response, NextFunction } from "express";

/** Express router instance for auth routes. */
const router = Router();

/**
 * POST /api/auth/login
 * Validates that email is a valid email and password is non-empty.
 */
router.post(
  "/login",
  [
    body("email")
      .isEmail()
      .withMessage("A valid email address is required.")
      .normalizeEmail(),
    body("password")
      .notEmpty()
      .withMessage("Password is required.")
      .isLength({ min: 6 })
      .withMessage("Password must be at least 6 characters."),
  ],
  login
);

/**
 * POST /api/auth/logout
 * No body required. Client should discard its token after this call.
 */
router.post("/logout", logout);

/**
 * GET /api/auth/me
 * Returns the authenticated admin's profile.
 * requireAuth middleware validates the JWT before the controller runs.
 */
router.get(
  "/me",
  (req: Request, res: Response, next: NextFunction) =>
    requireAuth(req as AuthenticatedRequest, res, next),
  (req: Request, res: Response, next: NextFunction) =>
    getMe(req as AuthenticatedRequest, res, next)
);

export default router;
