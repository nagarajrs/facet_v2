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
import templateRoutes from "./templates";
import tenantPortalRoutes from "./tenantPortal";
import { health } from "../controllers/healthController";
import { getMagicLinkReview, submitMagicLinkReview } from "../controllers/approvalController";
import { listTagsAdmin, createTag, deleteTag } from "../controllers/tagsController";
import { requireAuth } from "../middleware/auth";
import { AuthenticatedRequest } from "../types";

/** Root router — mounted at /api in app.ts. */
const router = Router();

/**
 * Health check — no authentication required.
 * Returns DB latency and per-category API status for the admin monitoring page.
 */
router.get("/health", health);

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

/**
 * Template routes — all protected (admin JWT).
 * Platform admins create/manage document folder structure templates.
 */
router.use(
  "/templates",
  (req: Request, res: Response, next: NextFunction) =>
    requireAuth(req as AuthenticatedRequest, res, next),
  templateRoutes
);

/**
 * Tenant portal routes — mixed auth.
 * Public: auth/login, config/:slug
 * Protected by tenant JWT: users, projects (CRUD)
 * Auth is applied per-route inside tenantPortal.ts.
 */
router.use("/tenant", tenantPortalRoutes);

/**
 * Public magic link review routes — no authentication required.
 * Used by external consultants and clients to review/approve documents.
 */
router.get("/public/review/:token", getMagicLinkReview);
router.post("/public/review/:token", submitMagicLinkReview);

/**
 * Platform admin: document tags management.
 * Requires admin JWT (same as /api/tenants, /api/templates, etc.).
 */
router.get(
  "/tags",
  (req: Request, res: Response, next: NextFunction) =>
    requireAuth(req as AuthenticatedRequest, res, next),
  listTagsAdmin
);
router.post(
  "/tags",
  (req: Request, res: Response, next: NextFunction) =>
    requireAuth(req as AuthenticatedRequest, res, next),
  createTag
);
router.delete(
  "/tags/:id",
  (req: Request, res: Response, next: NextFunction) =>
    requireAuth(req as AuthenticatedRequest, res, next),
  deleteTag
);

export default router;
