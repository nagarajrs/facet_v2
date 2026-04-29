/**
 * src/routes/tenantPortal.ts
 *
 * Router for all tenant portal API routes.
 * Mounted at /api/tenant in routes/index.ts.
 *
 * Public routes (no auth):
 *   POST /api/tenant/auth/login                 – Authenticate a tenant user
 *   GET  /api/tenant/config/by-domain/:domain   – Branding config by email domain
 *
 * Protected routes (requireTenantAuth):
 *   GET  /api/tenant/users          – Active users list (for PM dropdown)
 *   GET  /api/tenant/roles          – Platform roles list (for employee form)
 *
 *   Employees — admin or HR Manager only (create/update/toggle):
 *   GET    /api/tenant/employees          – List all employees
 *   POST   /api/tenant/employees          – Create employee
 *   PUT    /api/tenant/employees/:id      – Update employee
 *   PATCH  /api/tenant/employees/:id/status – Activate / deactivate
 *
 *   Projects — create restricted to admins; read/edit/delete open to all:
 *   GET    /api/tenant/projects       – List projects
 *   POST   /api/tenant/projects       – Create project (admin only)
 *   GET    /api/tenant/projects/:id   – Get project
 *   PUT    /api/tenant/projects/:id   – Update project
 *   DELETE /api/tenant/projects/:id   – Delete project
 *
 *   Tasks — reads open to all; mutations require admin or Project Manager:
 *   GET    /api/tenant/tasks          – List tasks (filters: projectId, status, priority, search)
 *   POST   /api/tenant/tasks          – Create task
 *   PUT    /api/tenant/tasks/:id      – Update task
 *   DELETE /api/tenant/tasks/:id      – Delete task
 *
 *   Templates (tenant view — read-only + create own):
 *   GET    /api/tenant/templates              – List templates visible to tenant
 *   POST   /api/tenant/templates              – Create tenant-private template
 *   GET    /api/tenant/templates/:id          – Get template with folder tree
 *   POST   /api/tenant/templates/:id/folders  – Add folder to own template
 *   PUT    /api/tenant/templates/:id/folders/:folderId – Rename folder
 *   DELETE /api/tenant/templates/:id/folders/:folderId – Delete folder
 *
 *   Documents (project document store):
 *   POST   /api/tenant/projects/:projectId/documents/apply-template – Apply template
 *   GET    /api/tenant/projects/:projectId/documents/folders         – Folder tree
 *   POST   /api/tenant/projects/:projectId/documents/folders         – Create folder
 *   DELETE /api/tenant/projects/:projectId/documents/folders/:folderId – Delete folder
 *   GET    /api/tenant/projects/:projectId/documents/files            – List files
 *   POST   /api/tenant/projects/:projectId/documents/files/upload     – Request upload URL
 *   POST   /api/tenant/projects/:projectId/documents/files/:fileId/confirm – Confirm upload
 *   GET    /api/tenant/projects/:projectId/documents/files/:fileId/download – Download URL
 *   DELETE /api/tenant/projects/:projectId/documents/files/:fileId    – Delete file
 *
 *   Project members (document permissions):
 *   GET    /api/tenant/projects/:projectId/members         – List members
 *   POST   /api/tenant/projects/:projectId/members         – Add member
 *   PUT    /api/tenant/projects/:projectId/members/:memberId – Update permissions
 *   DELETE /api/tenant/projects/:projectId/members/:memberId – Remove member
 */

import { Router, Request, Response, NextFunction } from "express";
import { body, param } from "express-validator";
import {
  requireTenantAuth,
  requireTenantAdmin,
  requireAdminOrHR,
  requireAdminOrPM,
} from "../middleware/tenantAuth";
import { login, configByDomain, users } from "../controllers/tenantAuthController";
import {
  list as listProjects,
  getById as getProjectById,
  create as createProject,
  update as updateProject,
  remove as removeProject,
} from "../controllers/projectController";
import {
  list as listEmployees,
  create as createEmployee,
  update as updateEmployee,
  toggleStatus as toggleEmployeeStatus,
  getRoles,
} from "../controllers/employeeController";
import {
  list as listTasks,
  create as createTask,
  update as updateTask,
  remove as removeTask,
} from "../controllers/taskController";
import { summary as dashboardSummary } from "../controllers/dashboardController";
import {
  listTemplatesForTenant,
  getTemplate as getTenantTemplate,
  createTemplate as createTenantTemplateHandler,
  addFolder as addTenantTemplateFolder,
  renameFolder as renameTenantTemplateFolder,
  deleteFolder as deleteTenantTemplateFolder,
} from "../controllers/templateController";
import {
  applyTemplate,
  getFolderTree,
  createFolder,
  deleteFolder as deleteDocFolder,
  getFiles,
  requestUpload,
  confirmUpload,
  getDownloadUrl,
  deleteFile,
} from "../controllers/documentController";
import {
  listMembers,
  addMember,
  updateMember,
  removeMember,
} from "../controllers/projectMemberController";
import { AuthenticatedRequest } from "../types";

const router = Router();

// ── Middleware adapters ───────────────────────────────────────────────────────
// Express's Router.use overloads need a plain RequestHandler signature; wrapping
// the typed middleware avoids the type mismatch on the req parameter.

const tenantAuth = (req: Request, res: Response, next: NextFunction) =>
  requireTenantAuth(req as AuthenticatedRequest, res, next);

const tenantAdmin = (req: Request, res: Response, next: NextFunction) =>
  requireTenantAdmin(req as AuthenticatedRequest, res, next);

const adminOrHR = (req: Request, res: Response, next: NextFunction) =>
  requireAdminOrHR(req as AuthenticatedRequest, res, next);

const adminOrPM = (req: Request, res: Response, next: NextFunction) =>
  requireAdminOrPM(req as AuthenticatedRequest, res, next);

// ── Auth ─────────────────────────────────────────────────────────────────────

router.post(
  "/auth/login",
  [
    body("email")
      .isEmail()
      .withMessage("A valid email address is required.")
      .normalizeEmail(),
    body("password").notEmpty().withMessage("Password is required."),
  ],
  login
);

// ── Public config ─────────────────────────────────────────────────────────────

router.get("/config/by-domain/:domain", configByDomain);

// ── Dashboard ─────────────────────────────────────────────────────────────────

router.get("/dashboard/summary", tenantAuth, dashboardSummary);

// ── Protected helpers ─────────────────────────────────────────────────────────

router.get("/users", tenantAuth, users);
router.get("/roles", tenantAuth, getRoles);

// ── Employees ─────────────────────────────────────────────────────────────────

// Any authenticated tenant user can see the employee list
router.get("/employees", tenantAuth, listEmployees);

// Create — admin or HR Manager only
router.post(
  "/employees",
  tenantAuth,
  adminOrHR,
  [
    body("name")
      .trim()
      .notEmpty()
      .withMessage("Employee name is required.")
      .isLength({ max: 255 })
      .withMessage("Name must be 255 characters or fewer."),

    body("email")
      .isEmail()
      .withMessage("A valid email address is required.")
      .normalizeEmail(),

    body("password")
      .isLength({ min: 8 })
      .withMessage("Password must be at least 8 characters."),

    body("roleId")
      .optional({ nullable: true })
      .isString()
      .withMessage("Role ID must be a string."),

    body("isAdmin")
      .optional()
      .isBoolean()
      .withMessage("isAdmin must be a boolean."),
  ],
  createEmployee
);

// Update — admin or HR Manager only
router.put(
  "/employees/:id",
  tenantAuth,
  adminOrHR,
  [
    param("id").notEmpty().withMessage("Employee ID is required."),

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
      .withMessage("Email must be a valid email address.")
      .normalizeEmail(),

    body("password")
      .optional()
      .custom((val) => {
        // Allow empty string (means "keep current") but reject < 8 char non-empty values
        if (val && val.length < 8) {
          throw new Error("Password must be at least 8 characters.");
        }
        return true;
      }),

    body("roleId")
      .optional({ nullable: true })
      .isString()
      .withMessage("Role ID must be a string."),

    body("isAdmin")
      .optional()
      .isBoolean()
      .withMessage("isAdmin must be a boolean."),
  ],
  updateEmployee
);

// Toggle active/inactive — admin or HR Manager only
router.patch(
  "/employees/:id/status",
  tenantAuth,
  adminOrHR,
  [
    param("id").notEmpty().withMessage("Employee ID is required."),
    body("isActive")
      .isBoolean()
      .withMessage("isActive must be a boolean (true = activate, false = deactivate)."),
  ],
  toggleEmployeeStatus
);

// ── Projects ──────────────────────────────────────────────────────────────────

router.get("/projects", tenantAuth, listProjects);

// Create — admin only
router.post(
  "/projects",
  tenantAuth,
  tenantAdmin,
  [
    body("name")
      .trim()
      .notEmpty()
      .withMessage("Project name is required.")
      .isLength({ max: 255 })
      .withMessage("Project name must be 255 characters or fewer."),

    body("location").optional().trim(),

    body("budget")
      .optional({ nullable: true })
      .isFloat({ min: 0 })
      .withMessage("Budget must be a non-negative number."),

    body("handoverDate")
      .optional({ nullable: true })
      .isISO8601()
      .withMessage("Handover date must be a valid ISO 8601 date (YYYY-MM-DD)."),

    body("clientName").optional().trim(),
    body("description").optional().trim(),

    body("assignedPmId")
      .optional({ nullable: true })
      .isString()
      .withMessage("Assigned PM must be a valid user ID."),
  ],
  createProject
);

router.get(
  "/projects/:id",
  tenantAuth,
  [param("id").notEmpty().withMessage("Project ID is required.")],
  getProjectById
);

router.put(
  "/projects/:id",
  tenantAuth,
  [
    param("id").notEmpty().withMessage("Project ID is required."),

    body("name")
      .optional()
      .trim()
      .notEmpty()
      .withMessage("Name cannot be empty.")
      .isLength({ max: 255 })
      .withMessage("Name must be 255 characters or fewer."),

    body("location").optional({ nullable: true }).trim(),

    body("budget")
      .optional({ nullable: true })
      .isFloat({ min: 0 })
      .withMessage("Budget must be a non-negative number."),

    body("handoverDate")
      .optional({ nullable: true })
      .isISO8601()
      .withMessage("Handover date must be a valid ISO 8601 date (YYYY-MM-DD)."),

    body("clientName").optional({ nullable: true }).trim(),
    body("description").optional({ nullable: true }).trim(),

    body("assignedPmId")
      .optional({ nullable: true })
      .isString()
      .withMessage("Assigned PM must be a valid user ID."),
  ],
  updateProject
);

router.delete(
  "/projects/:id",
  tenantAuth,
  [param("id").notEmpty().withMessage("Project ID is required.")],
  removeProject
);

// ── Tasks ─────────────────────────────────────────────────────────────────────

// List — all authenticated users can view tasks
router.get("/tasks", tenantAuth, listTasks);

// Create — admin or Project Manager only
router.post(
  "/tasks",
  tenantAuth,
  adminOrPM,
  [
    body("projectId").notEmpty().withMessage("Project ID is required."),

    body("title")
      .trim()
      .notEmpty()
      .withMessage("Task title is required.")
      .isLength({ max: 500 })
      .withMessage("Title must be 500 characters or fewer."),

    body("description").optional({ nullable: true }).trim(),

    body("status")
      .optional()
      .isIn(["TODO", "IN_PROGRESS", "DONE", "BLOCKED"])
      .withMessage("Status must be TODO, IN_PROGRESS, DONE, or BLOCKED."),

    body("priority")
      .optional()
      .isIn(["LOW", "MEDIUM", "HIGH"])
      .withMessage("Priority must be LOW, MEDIUM, or HIGH."),

    body("assignedToId")
      .optional({ nullable: true })
      .isString()
      .withMessage("Assigned user ID must be a string."),

    body("dueDate")
      .optional({ nullable: true })
      .isISO8601()
      .withMessage("Due date must be a valid ISO 8601 date (YYYY-MM-DD)."),
  ],
  createTask
);

// Update — admin or Project Manager only
router.put(
  "/tasks/:id",
  tenantAuth,
  adminOrPM,
  [
    param("id").notEmpty().withMessage("Task ID is required."),

    body("projectId").optional().notEmpty().withMessage("Project ID cannot be empty."),

    body("title")
      .optional()
      .trim()
      .notEmpty()
      .withMessage("Title cannot be empty.")
      .isLength({ max: 500 })
      .withMessage("Title must be 500 characters or fewer."),

    body("description").optional({ nullable: true }).trim(),

    body("status")
      .optional()
      .isIn(["TODO", "IN_PROGRESS", "DONE", "BLOCKED"])
      .withMessage("Status must be TODO, IN_PROGRESS, DONE, or BLOCKED."),

    body("priority")
      .optional()
      .isIn(["LOW", "MEDIUM", "HIGH"])
      .withMessage("Priority must be LOW, MEDIUM, or HIGH."),

    body("assignedToId")
      .optional({ nullable: true })
      .isString()
      .withMessage("Assigned user ID must be a string."),

    body("dueDate")
      .optional({ nullable: true })
      .isISO8601()
      .withMessage("Due date must be a valid ISO 8601 date (YYYY-MM-DD)."),
  ],
  updateTask
);

// Delete — admin or Project Manager only
router.delete(
  "/tasks/:id",
  tenantAuth,
  adminOrPM,
  [param("id").notEmpty().withMessage("Task ID is required.")],
  removeTask
);

// ── Templates (tenant view) ───────────────────────────────────────────────────

// Any authenticated user can list/view templates
router.get("/templates", tenantAuth, listTemplatesForTenant);
router.get("/templates/:id", tenantAuth, [param("id").notEmpty()], getTenantTemplate);

// Create a tenant-private template — admin or PM only
router.post(
  "/templates",
  tenantAuth,
  adminOrPM,
  [
    body("name").trim().notEmpty().withMessage("Template name is required."),
    body("description").optional({ nullable: true }).trim(),
  ],
  async (req: Request, res: Response) => {
    // Force tenantId from JWT so tenants can only create templates for themselves
    req.body.tenantId = (req as AuthenticatedRequest).tenantUser!.tenantId;
    return createTenantTemplateHandler(req as AuthenticatedRequest, res);
  }
);

router.post(
  "/templates/:id/folders",
  tenantAuth,
  adminOrPM,
  [
    param("id").notEmpty(),
    body("name").trim().notEmpty().withMessage("Folder name is required."),
    body("parentId").optional({ nullable: true }).isString(),
    body("sortOrder").optional().isInt({ min: 0 }),
  ],
  addTenantTemplateFolder
);

router.put(
  "/templates/:id/folders/:folderId",
  tenantAuth,
  adminOrPM,
  [
    param("id").notEmpty(),
    param("folderId").notEmpty(),
    body("name").trim().notEmpty().withMessage("Folder name is required."),
  ],
  renameTenantTemplateFolder
);

router.delete(
  "/templates/:id/folders/:folderId",
  tenantAuth,
  adminOrPM,
  [param("id").notEmpty(), param("folderId").notEmpty()],
  deleteTenantTemplateFolder
);

// ── Documents ─────────────────────────────────────────────────────────────────

// Apply template to project — admin or PM only
router.post(
  "/projects/:projectId/documents/apply-template",
  tenantAuth,
  adminOrPM,
  [
    param("projectId").notEmpty(),
    body("templateId").notEmpty().withMessage("Template ID is required."),
  ],
  applyTemplate
);

// Folder tree — read requires canView permission (checked in controller)
router.get("/projects/:projectId/documents/folders", tenantAuth, [param("projectId").notEmpty()], getFolderTree);

// Create folder — requires canUpload
router.post(
  "/projects/:projectId/documents/folders",
  tenantAuth,
  [
    param("projectId").notEmpty(),
    body("name").trim().notEmpty().withMessage("Folder name is required."),
    body("parentId").optional({ nullable: true }).isString(),
  ],
  createFolder
);

// Delete folder — requires canUpload
router.delete(
  "/projects/:projectId/documents/folders/:folderId",
  tenantAuth,
  [param("projectId").notEmpty(), param("folderId").notEmpty()],
  deleteDocFolder
);

// List files — requires canView
router.get("/projects/:projectId/documents/files", tenantAuth, [param("projectId").notEmpty()], getFiles);

// Request presigned upload URL — requires canUpload
router.post(
  "/projects/:projectId/documents/files/upload",
  tenantAuth,
  [
    param("projectId").notEmpty(),
    body("fileName").trim().notEmpty().withMessage("File name is required."),
    body("mimeType").trim().notEmpty().withMessage("MIME type is required."),
    body("folderId").optional({ nullable: true }).isString(),
  ],
  requestUpload
);

// Confirm upload complete
router.post(
  "/projects/:projectId/documents/files/:fileId/confirm",
  tenantAuth,
  [
    param("projectId").notEmpty(),
    param("fileId").notEmpty(),
    body("sizeBytes").isInt({ min: 0 }).withMessage("sizeBytes must be a non-negative integer."),
  ],
  confirmUpload
);

// Get presigned download URL — requires canDownload
router.get(
  "/projects/:projectId/documents/files/:fileId/download",
  tenantAuth,
  [param("projectId").notEmpty(), param("fileId").notEmpty()],
  getDownloadUrl
);

// Delete file — requires canUpload
router.delete(
  "/projects/:projectId/documents/files/:fileId",
  tenantAuth,
  [param("projectId").notEmpty(), param("fileId").notEmpty()],
  deleteFile
);

// ── Project Members (document permissions) ────────────────────────────────────

router.get(
  "/projects/:projectId/members",
  tenantAuth,
  [param("projectId").notEmpty()],
  listMembers
);

router.post(
  "/projects/:projectId/members",
  tenantAuth,
  adminOrPM,
  [
    param("projectId").notEmpty(),
    body("userId").notEmpty().withMessage("User ID is required."),
    body("canView").optional().isBoolean(),
    body("canUpload").optional().isBoolean(),
    body("canDownload").optional().isBoolean(),
  ],
  addMember
);

router.put(
  "/projects/:projectId/members/:memberId",
  tenantAuth,
  adminOrPM,
  [
    param("projectId").notEmpty(),
    param("memberId").notEmpty(),
    body("canView").optional().isBoolean(),
    body("canUpload").optional().isBoolean(),
    body("canDownload").optional().isBoolean(),
  ],
  updateMember
);

router.delete(
  "/projects/:projectId/members/:memberId",
  tenantAuth,
  adminOrPM,
  [param("projectId").notEmpty(), param("memberId").notEmpty()],
  removeMember
);

export default router;
