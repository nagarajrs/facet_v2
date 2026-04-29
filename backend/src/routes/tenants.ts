/**
 * src/routes/tenants.ts
 *
 * Express router for tenant management endpoints.
 * All routes require a valid admin JWT (requireAuth applied at index level).
 *
 * Routes:
 *   GET    /api/tenants                 – List tenants (paginated)
 *   POST   /api/tenants                 – Create a new tenant
 *   GET    /api/tenants/:id             – Get a single tenant
 *   PUT    /api/tenants/:id             – Update a tenant
 *   PATCH  /api/tenants/:id/status      – Change tenant lifecycle status
 *   DELETE /api/tenants/:id             – Delete a tenant
 */

import { Router } from "express";
import { body, param } from "express-validator";
import { TenantStatus } from "../db/schema";
import {
  list,
  getById,
  getAdmin,
  create,
  update,
  updateStatus,
  remove,
} from "../controllers/tenantController";

/** Express router instance for tenant routes. */
const router = Router();

/** Valid tenant status values used in request validation. */
const VALID_STATUSES: TenantStatus[] = ["ACTIVE", "SUSPENDED", "TRIAL", "INACTIVE"];

// GET /api/tenants
router.get("/", list);

// GET /api/tenants/:id
router.get(
  "/:id",
  [param("id").notEmpty().withMessage("Tenant ID is required.")],
  getById
);

// GET /api/tenants/:id/admin
router.get(
  "/:id/admin",
  [param("id").notEmpty().withMessage("Tenant ID is required.")],
  getAdmin
);

// POST /api/tenants
router.post(
  "/",
  [
    // ── Firm fields ───────────────────────────────────────────────────────────
    body("name")
      .trim()
      .notEmpty()
      .withMessage("Firm name is required.")
      .isLength({ max: 255 })
      .withMessage("Firm name must be 255 characters or fewer."),

    body("email")
      .isEmail()
      .withMessage("A valid contact email is required.")
      .normalizeEmail(),

    body("domain")
      .trim()
      .notEmpty()
      .withMessage("Domain is required (e.g. acmearchitects.com).")
      .isFQDN({ allow_trailing_dot: false, allow_underscores: false })
      .withMessage("Domain must be a valid fully-qualified domain name (e.g. acmearchitects.com)."),

    body("phone")
      .optional()
      .isMobilePhone("any")
      .withMessage("Phone must be a valid phone number."),

    body("planId")
      .optional()
      .isString()
      .withMessage("Plan ID must be a string."),

    body("logo")
      .optional()
      .isURL()
      .withMessage("Logo must be a valid URL."),

    body("colorCode")
      .optional()
      .matches(/^#[0-9A-Fa-f]{6}$/)
      .withMessage("Color code must be a valid 6-digit hex color (e.g. #1A2B3C)."),

    // ── Tenant admin user ─────────────────────────────────────────────────────
    body("adminUser.name")
      .trim()
      .notEmpty()
      .withMessage("Tenant admin name is required."),

    body("adminUser.email")
      .isEmail()
      .withMessage("Tenant admin email must be a valid email address.")
      .normalizeEmail(),

    body("adminUser.password")
      .isLength({ min: 8 })
      .withMessage("Tenant admin password must be at least 8 characters."),
  ],
  create
);

// PUT /api/tenants/:id
router.put(
  "/:id",
  [
    param("id").notEmpty().withMessage("Tenant ID is required."),

    body("name")
      .optional()
      .trim()
      .notEmpty()
      .withMessage("Name cannot be empty.")
      .isLength({ max: 255 })
      .withMessage("Name must be 255 characters or fewer."),

    body("email")
      .optional()
      .isEmail()
      .withMessage("Email must be valid.")
      .normalizeEmail(),

    body("planId")
      .optional({ nullable: true })
      .isString()
      .withMessage("Plan ID must be a string."),

    body("logo")
      .optional({ nullable: true })
      .isURL()
      .withMessage("Logo must be a valid URL."),

    body("domain")
      .optional({ nullable: true })
      .isFQDN({ allow_trailing_dot: false, allow_underscores: false })
      .withMessage("Domain must be a valid fully-qualified domain name."),

    body("colorCode")
      .optional({ nullable: true })
      .matches(/^#[0-9A-Fa-f]{6}$/)
      .withMessage("Color code must be a valid 6-digit hex color (e.g. #1A2B3C)."),

    body("adminUser.name")
      .optional()
      .trim()
      .notEmpty()
      .withMessage("Admin name cannot be empty."),

    body("adminUser.email")
      .optional()
      .isEmail()
      .withMessage("Admin email must be a valid email address.")
      .normalizeEmail(),

    body("adminUser.password")
      .optional()
      .isLength({ min: 8 })
      .withMessage("Admin password must be at least 8 characters."),
  ],
  update
);

// PATCH /api/tenants/:id/status
router.patch(
  "/:id/status",
  [
    param("id").notEmpty().withMessage("Tenant ID is required."),

    body("status")
      .isIn(VALID_STATUSES)
      .withMessage(`Status must be one of: ${VALID_STATUSES.join(", ")}.`),
  ],
  updateStatus
);

// DELETE /api/tenants/:id
router.delete(
  "/:id",
  [param("id").notEmpty().withMessage("Tenant ID is required.")],
  remove
);

export default router;
