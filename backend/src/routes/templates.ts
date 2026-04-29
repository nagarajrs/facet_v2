/**
 * src/routes/templates.ts
 *
 * Platform admin routes for template CRUD and folder tree management.
 * Mounted at /api/templates in routes/index.ts.
 * All routes are protected by requireAuth (applied at mount point).
 *
 * GET    /api/templates              – List all templates (platform + all tenant)
 * POST   /api/templates              – Create platform or tenant template
 * GET    /api/templates/:id          – Get template with folder tree
 * PUT    /api/templates/:id          – Update template name/description
 * DELETE /api/templates/:id          – Delete template
 *
 * POST   /api/templates/:id/folders           – Add folder to template
 * PUT    /api/templates/:id/folders/:folderId – Rename folder
 * DELETE /api/templates/:id/folders/:folderId – Delete folder (and descendants)
 */

import { Router } from "express";
import { body, param } from "express-validator";
import {
  listTemplates,
  getTemplate,
  createTemplate,
  updateTemplate,
  deleteTemplate,
  addFolder,
  renameFolder,
  deleteFolder,
} from "../controllers/templateController";

const router = Router();

// ── Templates ─────────────────────────────────────────────────────────────────

router.get("/", listTemplates);

router.post(
  "/",
  [
    body("name")
      .trim()
      .notEmpty()
      .withMessage("Template name is required.")
      .isLength({ max: 255 })
      .withMessage("Name must be 255 characters or fewer."),
    body("description").optional({ nullable: true }).trim(),
    body("tenantId").optional({ nullable: true }).isString().withMessage("Tenant ID must be a string."),
  ],
  createTemplate
);

router.get("/:id", [param("id").notEmpty()], getTemplate);

router.put(
  "/:id",
  [
    param("id").notEmpty(),
    body("name").optional().trim().notEmpty().withMessage("Name cannot be empty."),
    body("description").optional({ nullable: true }).trim(),
  ],
  updateTemplate
);

router.delete("/:id", [param("id").notEmpty()], deleteTemplate);

// ── Folders ───────────────────────────────────────────────────────────────────

router.post(
  "/:id/folders",
  [
    param("id").notEmpty(),
    body("name").trim().notEmpty().withMessage("Folder name is required."),
    body("parentId").optional({ nullable: true }).isString(),
    body("sortOrder").optional().isInt({ min: 0 }).withMessage("sortOrder must be a non-negative integer."),
  ],
  addFolder
);

router.put(
  "/:id/folders/:folderId",
  [
    param("id").notEmpty(),
    param("folderId").notEmpty(),
    body("name").trim().notEmpty().withMessage("Folder name is required."),
  ],
  renameFolder
);

router.delete(
  "/:id/folders/:folderId",
  [param("id").notEmpty(), param("folderId").notEmpty()],
  deleteFolder
);

export default router;
