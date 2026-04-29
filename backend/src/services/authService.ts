/**
 * src/services/authService.ts
 *
 * Business logic for admin authentication.
 *
 * Responsibilities:
 *   - Validate login credentials against the database.
 *   - Issue JWTs upon successful authentication.
 *   - Return sanitized admin data (password never exposed to callers).
 *
 * NOTE: This service handles local email/password auth only.
 * SSO via Xovo Systems Azure AD is planned — see docs/sso-migration.md.
 */

import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { db } from "../config/database";
import { env } from "../config/env";
import { AppError } from "../middleware/errorHandler";
import { JwtPayload } from "../types";

/**
 * Shape returned after a successful login.
 * The hashed password is never included.
 */
export interface LoginResult {
  /** Signed JWT for the authenticated admin session. */
  token: string;
  /** Sanitized admin profile — no password field. */
  admin: {
    id: string;
    email: string;
    name: string;
    createdAt: Date;
  };
}

/**
 * Authenticates an admin by email and password.
 *
 * Steps:
 *   1. Look up the admin record by email.
 *   2. Compare the submitted password against the stored bcrypt hash.
 *   3. On success, issue a signed JWT.
 *
 * A deliberately vague "Invalid credentials" error is returned whether the
 * email does not exist or the password is wrong — prevents user enumeration.
 *
 * @param email    - Admin's email address (login username).
 * @param password - Plain-text password submitted via the login form.
 * @returns        JWT token and sanitized admin profile.
 * @throws AppError 401 if credentials are invalid.
 */
export async function loginAdmin(
  email: string,
  password: string
): Promise<LoginResult> {
  // Fetch the admin record by email (returns undefined if not found)
  const admin = await db.query.admins.findFirst({
    where: (a, { eq }) => eq(a.email, email.toLowerCase().trim()),
  });

  /**
   * Always run bcrypt.compare, even when no admin was found.
   * This prevents timing-based user enumeration — the response time is
   * the same whether the email exists or not.
   */
  const passwordToCompare =
    admin?.password ?? "$2b$10$invalidhashplaceholder1234567890";
  const isPasswordValid = await bcrypt.compare(password, passwordToCompare);

  if (!admin || !isPasswordValid) {
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
  }

  // Build a minimal JWT payload — no sensitive data inside tokens
  const payload: JwtPayload = {
    adminId: admin.id,
    email: admin.email,
    role: "ADMIN",
  };

  const token = jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN,
  } as jwt.SignOptions);

  return {
    token,
    admin: {
      id: admin.id,
      email: admin.email,
      name: admin.name,
      createdAt: admin.createdAt,
    },
  };
}

/**
 * Returns the profile of the currently authenticated admin.
 * Used by GET /api/auth/me to verify the token is still valid and to populate
 * the frontend user context on page load.
 *
 * @param adminId - Admin CUID extracted from the verified JWT payload.
 * @returns       Sanitized profile — no password field.
 * @throws AppError 404 if the admin record no longer exists.
 */
export async function getAdminProfile(adminId: string): Promise<{
  id: string;
  email: string;
  name: string;
  createdAt: Date;
}> {
  const admin = await db.query.admins.findFirst({
    where: (a, { eq }) => eq(a.id, adminId),
    columns: {
      id: true,
      email: true,
      name: true,
      createdAt: true,
    },
  });

  if (!admin) {
    throw new AppError(404, "ADMIN_NOT_FOUND", "Admin account not found.");
  }

  return admin;
}
