/**
 * src/routes/tenants.ts
 *
 * Express router for tenant management endpoints.
 * All routes require a valid admin JWT (requireAuth applied at index level).
 *
 * Routes:
 *   GET    /api/tenants                    – List tenants (paginated)
 *   POST   /api/tenants                    – Create a new tenant
 *   GET    /api/tenants/:id                – Get a single tenant
 *   PUT    /api/tenants/:id                – Update a tenant
 *   PATCH  /api/tenants/:id/status         – Change tenant status (ACTIVE/SUSPENDED/TRIAL only)
 *   POST   /api/tenants/:id/request-deletion – SUSPENDED → PENDING_DELETION (slug-confirmed)
 *   POST   /api/tenants/:id/cancel-deletion  – PENDING_DELETION → SUSPENDED
 *   POST   /api/tenants/:id/purge            – Execute the purge → DELETED (slug-confirmed)
 *
 * There is no DELETE /api/tenants/:id — deletion only ever happens through
 * the guarded request-deletion → purge lifecycle above (or the GDPR fast
 * lane via purge's skipGracePeriod flag), never a single-step delete.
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
  requestDeletion,
  cancelDeletion,
  purge,
} from "../controllers/tenantController";

/** Express router instance for tenant routes. */
const router = Router();

/**
 * Valid tenant status values for the generic status PATCH.
 * PENDING_DELETION/DELETED are deliberately excluded — those are only
 * reachable via the dedicated request-deletion/purge endpoints below, never
 * a casual dropdown selection. INACTIVE is deprecated (superseded by
 * SUSPENDED) and also excluded from new writes.
 */
const VALID_STATUSES: TenantStatus[] = ["ACTIVE", "SUSPENDED", "TRIAL"];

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

// POST /api/tenants/:id/request-deletion
router.post(
  "/:id/request-deletion",
  [
    param("id").notEmpty().withMessage("Tenant ID is required."),
    body("slug").notEmpty().withMessage("Type the tenant's slug to confirm."),
  ],
  requestDeletion
);

// POST /api/tenants/:id/cancel-deletion
router.post(
  "/:id/cancel-deletion",
  [param("id").notEmpty().withMessage("Tenant ID is required.")],
  cancelDeletion
);

// POST /api/tenants/:id/purge
router.post(
  "/:id/purge",
  [
    param("id").notEmpty().withMessage("Tenant ID is required."),
    body("slug").notEmpty().withMessage("Type the tenant's slug to confirm."),
    body("skipGracePeriod").optional().isBoolean(),
    body("reason").optional().isString(),
  ],
  purge
);

export default router;
