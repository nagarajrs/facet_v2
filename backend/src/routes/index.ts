/**
 * src/routes/index.ts
 *
 * Central router that mounts all feature routers under their respective paths.
 * Also applies the requireAuth middleware to all protected route groups.
 *
 * Route map:
 *   /api/auth        → authRoutes     (login, logout, me)
 *   /api/tenants     → tenantRoutes   (CRUD — protected)
 *   /api/pricing     → pricingRoutes  (CRUD — protected)
 *   /api/upload      → uploadRoutes   (file uploads — protected)
 *   /api/roles       → roleRoutes     (role management — protected)
 */

import { Router, Request, Response, NextFunction } from "express";
import authRoutes from "./auth";
import tenantRoutes from "./tenants";
import pricingRoutes from "./pricing";
import uploadRoutes from "./upload";
import roleRoutes from "./roles";
import { requireAuth } from "../middleware/auth";
import { AuthenticatedRequest } from "../types";

/** Root router — mounted at /api in app.ts. */
const router = Router();

/**
 * Auth routes — partially public.
 * /login and /logout are open; /me is protected internally via requireAuth
 * applied inside the auth router.
 */
router.use("/auth", authRoutes);

/**
 * Tenant routes — all protected.
 * The requireAuth middleware is applied here so every tenant endpoint
 * requires a valid JWT without repeating it in the tenant router.
 */
router.use(
  "/tenants",
  (req: Request, res: Response, next: NextFunction) =>
    requireAuth(req as AuthenticatedRequest, res, next),
  tenantRoutes
);

/**
 * Pricing routes — all protected.
 */
router.use(
  "/pricing",
  (req: Request, res: Response, next: NextFunction) =>
    requireAuth(req as AuthenticatedRequest, res, next),
  pricingRoutes
);

/**
 * Upload routes — all protected.
 * Handles multipart/form-data file uploads (e.g. tenant logos to S3).
 * Note: do NOT add express.json() body parsing here — multer handles the
 * multipart body and they cannot be used on the same request simultaneously.
 */
router.use(
  "/upload",
  (req: Request, res: Response, next: NextFunction) =>
    requireAuth(req as AuthenticatedRequest, res, next),
  uploadRoutes
);

/**
 * Role routes — all protected.
 * Manages system-wide roles that tenant admins will assign to their staff.
 */
router.use(
  "/roles",
  (req: Request, res: Response, next: NextFunction) =>
    requireAuth(req as AuthenticatedRequest, res, next),
  roleRoutes
);

export default router;
