/**
 * src/routes/roles.ts
 *
 * Express router for role management endpoints.
 * All routes require a valid admin JWT (requireAuth applied at index level).
 *
 * Routes:
 *   GET    /api/roles        – List all roles (system + custom)
 *   POST   /api/roles        – Create a custom role
 *   GET    /api/roles/:id    – Get a single role
 *   PUT    /api/roles/:id    – Update a role (name or description)
 *   DELETE /api/roles/:id    – Delete a custom role (system roles are protected)
 */

import { Router } from "express";
import { body, param } from "express-validator";
import {
  list,
  getById,
  create,
  update,
  remove,
} from "../controllers/roleController";

/** Express router instance for role routes. */
const router = Router();

// GET /api/roles
router.get("/", list);

// GET /api/roles/:id
router.get(
  "/:id",
  [param("id").notEmpty().withMessage("Role ID is required.")],
  getById
);

// POST /api/roles
router.post(
  "/",
  [
    body("name")
      .trim()
      .notEmpty()
      .withMessage("Role name is required.")
      .isLength({ max: 100 })
      .withMessage("Role name must be 100 characters or fewer."),

    body("description")
      .optional()
      .isLength({ max: 500 })
      .withMessage("Description must be 500 characters or fewer."),
  ],
  create
);

// PUT /api/roles/:id
router.put(
  "/:id",
  [
    param("id").notEmpty().withMessage("Role ID is required."),

    body("name")
      .optional()
      .trim()
      .notEmpty()
      .withMessage("Role name cannot be empty.")
      .isLength({ max: 100 })
      .withMessage("Role name must be 100 characters or fewer."),

    body("description")
      .optional()
      .isLength({ max: 500 })
      .withMessage("Description must be 500 characters or fewer."),
  ],
  update
);

// DELETE /api/roles/:id
router.delete(
  "/:id",
  [param("id").notEmpty().withMessage("Role ID is required.")],
  remove
);

export default router;
