/**
 * src/routes/pricing.ts
 *
 * Express router for pricing plan management endpoints.
 * All routes require a valid admin JWT (requireAuth applied at index level).
 *
 * Routes:
 *   GET    /api/pricing                      – List all plans
 *   POST   /api/pricing                      – Create a plan
 *   GET    /api/pricing/:id                  – Get a single plan
 *   PUT    /api/pricing/:id                  – Update a plan
 *   PATCH  /api/pricing/:id/deactivate       – Soft-delete (deactivate) a plan
 *   DELETE /api/pricing/:id                  – Hard-delete a plan (if no tenants)
 */

import { Router } from "express";
import { body, param } from "express-validator";
import {
  list,
  getById,
  create,
  update,
  deactivate,
  remove,
} from "../controllers/pricingController";

/** Express router instance for pricing routes. */
const router = Router();

// GET /api/pricing
router.get("/", list);

// GET /api/pricing/:id
router.get(
  "/:id",
  [param("id").notEmpty().withMessage("Plan ID is required.")],
  getById
);

// POST /api/pricing
router.post(
  "/",
  [
    body("name")
      .trim()
      .notEmpty()
      .withMessage("Plan name is required.")
      .isLength({ max: 100 })
      .withMessage("Plan name must be 100 characters or fewer."),

    body("price")
      .isFloat({ min: 0 })
      .withMessage("Price must be a non-negative number."),

    body("currency")
      .optional()
      .isLength({ min: 3, max: 3 })
      .withMessage("Currency must be a 3-letter ISO 4217 code (e.g. USD)."),

    body("maxUsers")
      .optional({ nullable: true })
      .isInt({ min: 1 })
      .withMessage("maxUsers must be a positive integer or null (unlimited)."),

    body("maxProjects")
      .optional({ nullable: true })
      .isInt({ min: 1 })
      .withMessage("maxProjects must be a positive integer or null (unlimited)."),

    body("features")
      .optional()
      .isArray()
      .withMessage("Features must be an array of strings."),

    body("features.*")
      .optional()
      .isString()
      .withMessage("Each feature must be a string."),
  ],
  create
);

// PUT /api/pricing/:id
router.put(
  "/:id",
  [
    param("id").notEmpty().withMessage("Plan ID is required."),

    body("name")
      .optional()
      .trim()
      .notEmpty()
      .withMessage("Name cannot be empty.")
      .isLength({ max: 100 })
      .withMessage("Name must be 100 characters or fewer."),

    body("price")
      .optional()
      .isFloat({ min: 0 })
      .withMessage("Price must be a non-negative number."),

    body("isActive")
      .optional()
      .isBoolean()
      .withMessage("isActive must be a boolean."),

    body("features")
      .optional()
      .isArray()
      .withMessage("Features must be an array."),
  ],
  update
);

// PATCH /api/pricing/:id/deactivate
router.patch(
  "/:id/deactivate",
  [param("id").notEmpty().withMessage("Plan ID is required.")],
  deactivate
);

// DELETE /api/pricing/:id
router.delete(
  "/:id",
  [param("id").notEmpty().withMessage("Plan ID is required.")],
  remove
);

export default router;
