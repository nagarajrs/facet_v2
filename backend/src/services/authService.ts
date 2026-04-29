/**
 * src/services/authService.ts
 *
 * Business logic for admin authentication.
 *
 * Responsibilities:
 *   - Validate login credentials against the database.
 *   - Issue JWTs upon successful authentication.
 *   - Return sanitized admin data (no passwords exposed to callers).
 *
 * NOTE: This service handles local email/password auth only.
 * SSO via Xovo Systems email is planned for a future release
 * (see docs/sso-migration.md for migration guide).
 */

import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { prisma } from "../config/database";
import { env } from "../config/env";
import { AppError } from "../middleware/errorHandler";
import { JwtPayload } from "../types";

/**
 * Shape of the data returned after a successful login.
 * Excludes the hashed password — never expose it outside the service layer.
 */
export interface LoginResult {
  /** Signed JWT for the authenticated admin session. */
  token: string;

  /** Sanitized admin profile (no password field). */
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
 *  1. Look up the admin by email.
 *  2. Compare the provided plain-text password with the stored bcrypt hash.
 *  3. If valid, issue a signed JWT containing the admin's identity.
 *
 * A deliberately vague error ("Invalid credentials") is returned whether the
 * email does not exist or the password is wrong — this prevents user enumeration.
 *
 * @param email    - The admin's email address (login username).
 * @param password - The plain-text password submitted via the login form.
 * @returns        A LoginResult containing the JWT and sanitized admin data.
 * @throws AppError 401 if credentials are invalid.
 */
export async function loginAdmin(
  email: string,
  password: string
): Promise<LoginResult> {
  // Fetch the admin record — include password for comparison only
  const admin = await prisma.admin.findUnique({
    where: { email: email.toLowerCase().trim() },
  });

  // Use a constant-time comparison even when admin is not found to prevent
  // timing-based user enumeration (bcrypt.compare handles this correctly)
  const passwordToCompare = admin?.password ?? "$2b$10$invalidhashplaceholder1234567890";
  const isPasswordValid = await bcrypt.compare(password, passwordToCompare);

  if (!admin || !isPasswordValid) {
    throw new AppError(
      401,
      "INVALID_CREDENTIALS",
      "Invalid email or password."
    );
  }

  // Build the JWT payload — keep it minimal (no sensitive data in tokens)
  const payload: JwtPayload = {
    adminId: admin.id,
    email: admin.email,
    role: "ADMIN",
  };

  // Sign the token with the application secret and configured expiry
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
 * Used by the GET /api/auth/me endpoint to verify a token is still valid
 * and to populate the frontend's user context on page load.
 *
 * @param adminId - The admin's CUID extracted from the verified JWT payload.
 * @returns       Sanitized admin profile (no password).
 * @throws AppError 404 if the admin record no longer exists.
 */
export async function getAdminProfile(adminId: string): Promise<{
  id: string;
  email: string;
  name: string;
  createdAt: Date;
}> {
  const admin = await prisma.admin.findUnique({
    where: { id: adminId },
    select: {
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
