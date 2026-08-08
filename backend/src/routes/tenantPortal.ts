/**
 * src/routes/tenantPortal.ts
 *
 * Router for all tenant portal API routes.
 * Mounted at /api/tenant in routes/index.ts.
 *
 * Public routes (no auth):
 *   POST /api/tenant/auth/login                 – Authenticate a tenant user
 *   POST /api/tenant/auth/forgot-password       – Request a password reset link (rate-limited)
 *   POST /api/tenant/auth/reset-password        – Redeem a reset token, set new password
 *   POST /api/tenant/auth/complete-first-login  – Set permanent password (client first login)
 *   GET  /api/tenant/config/by-domain/:domain   – Branding config by email domain
 *   GET  /api/tenant/config/by-slug/:slug       – Branding config by workspace slug (free-mail-domain tenants)
 *
 * Protected routes (requireTenantAuth):
 *   GET  /api/tenant/users          – Active users list (for PM dropdown)
 *   GET  /api/tenant/roles          – Platform roles list (for employee form)
 *
 *   Employees — admin or HR Manager only (create/update/toggle):
 *   GET    /api/tenant/employees               – List all employees
 *   POST   /api/tenant/employees               – Create employee
 *   PUT    /api/tenant/employees/:id           – Update employee
 *   PATCH  /api/tenant/employees/:id/status    – Activate / deactivate
 *
 *   Projects — create/update/delete restricted to admins; read open to all:
 *   GET    /api/tenant/projects       – List projects
 *   POST   /api/tenant/projects       – Create project (admin only)
 *   GET    /api/tenant/projects/:id   – Get project
 *   PUT    /api/tenant/projects/:id   – Update project (admin only)
 *   DELETE /api/tenant/projects/:id   – Delete project (admin only)
 *   PATCH  /api/tenant/projects/:id/budget-access – Set budget viewers (this project's PM or admin)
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
 *   POST   /api/tenant/projects/:projectId/documents/apply-template        – Apply folder template
 *   GET    /api/tenant/projects/:projectId/documents/folders               – Folder tree
 *   POST   /api/tenant/projects/:projectId/documents/folders               – Create folder
 *   DELETE /api/tenant/projects/:projectId/documents/folders/:folderId     – Delete folder
 *   GET    /api/tenant/projects/:projectId/documents/files                 – List files
 *   GET    /api/tenant/projects/:projectId/documents/files/check           – Check if filename exists
 *   POST   /api/tenant/projects/:projectId/documents/files/upload          – Request upload URL (v1)
 *   POST   /api/tenant/projects/:projectId/documents/files/:fileId/confirm – Confirm v1 upload
 *   GET    /api/tenant/projects/:projectId/documents/files/:fileId         – File detail
 *   DELETE /api/tenant/projects/:projectId/documents/files/:fileId         – Delete file
 *   GET    /api/tenant/projects/:projectId/documents/files/:fileId/view    – Inline view URL
 *   GET    /api/tenant/projects/:projectId/documents/files/:fileId/download – Download URL
 *   POST   /api/tenant/projects/:projectId/documents/files/:fileId/new-version-url – New version URL
 *   POST   /api/tenant/projects/:projectId/documents/files/:fileId/confirm-new-version – Confirm new version
 *   POST   /api/tenant/projects/:projectId/documents/files/:fileId/restore-version – Restore old version
 *
 *   Approval workflow:
 *   POST   /api/tenant/projects/:projectId/documents/files/:fileId/request-approval
 *   POST   /api/tenant/projects/:projectId/documents/files/:fileId/respond
 *   POST   /api/tenant/projects/:projectId/documents/files/:fileId/cancel-approval
 *   POST   /api/tenant/projects/:projectId/documents/files/:fileId/share-consultant
 *   POST   /api/tenant/projects/:projectId/documents/files/:fileId/share-client
 *   POST   /api/tenant/projects/:projectId/documents/files/:fileId/resend-link
 *   GET    /api/tenant/projects/:projectId/documents/files/:fileId/approval-state
 *
 *   Folder permissions (role-based, admin or PM only for mutations):
 *   GET    /api/tenant/projects/:projectId/documents/folders/:folderId/permissions  – Matrix
 *   POST   /api/tenant/projects/:projectId/documents/folders/:folderId/permissions  – Set permission
 *   POST   /api/tenant/projects/:projectId/documents/folders/:folderId/push-down    – Bulk push-down
 *   PATCH  /api/tenant/projects/:projectId/documents/folders/:folderId/inheritance  – Toggle stopInheritance
 *
 *   File permissions (role-based, admin or PM only for mutations):
 *   GET    /api/tenant/projects/:projectId/documents/files/:fileId/permissions  – Role permissions
 *   POST   /api/tenant/projects/:projectId/documents/files/:fileId/permissions  – Set permission
 *
 *   Permission audit log:
 *   GET    /api/tenant/projects/:projectId/audit             – Query log (with filters)
 *   GET    /api/tenant/projects/:projectId/audit/export/csv  – Download CSV
 *   GET    /api/tenant/projects/:projectId/audit/export/pdf  – Download PDF
 *
 *   Project members (role-based):
 *   GET    /api/tenant/projects/:projectId/members              – List members (grouped)
 *   POST   /api/tenant/projects/:projectId/members              – Add member with role
 *   DELETE /api/tenant/projects/:projectId/members/:memberId    – Remove one role assignment
 *   DELETE /api/tenant/projects/:projectId/members/:userId/all  – Remove all role assignments
 *
 *   Client invitations:
 *   GET    /api/tenant/projects/:projectId/clients                      – List invitations
 *   POST   /api/tenant/projects/:projectId/clients/invite               – Invite client
 *   DELETE /api/tenant/projects/:projectId/clients/:invitationId        – Revoke invitation
 *
 *   Document tags:
 *   GET    /api/tenant/tags – List all platform document tags
 */

import { Router, Request, Response, NextFunction } from "express";
import { body, param } from "express-validator";
import {
  requireTenantAuth,
  requireTenantAdmin,
  requireAdminOrHR,
  requireAdminOrPM,
} from "../middleware/tenantAuth";
import { login, configByDomain, configBySlug, users, completeFirstLogin, forgotPassword, resetPassword } from "../controllers/tenantAuthController";
import { forgotPasswordRateLimiter } from "../middleware/rateLimiters";
import {
  list as listProjects,
  getById as getProjectById,
  create as createProject,
  update as updateProject,
  remove as removeProject,
  setBudgetAccess,
} from "../controllers/projectController";
import {
  list as listEmployees,
  create as createEmployee,
  update as updateEmployee,
  toggleStatus as toggleEmployeeStatus,
  getRoles,
} from "../controllers/employeeController";
import {
  list as listTenantRoles,
  create as createTenantRole,
  update as updateTenantRole,
  remove as removeTenantRole,
} from "../controllers/tenantRoleController";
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
  getFileDetail,
  checkExistingFile,
  requestUpload,
  confirmUpload,
  requestNewVersionUpload,
  confirmNewVersionUpload,
  restoreVersion,
  getViewUrl,
  getDownloadUrl,
  deleteFile,
} from "../controllers/documentController";
import {
  requestApproval,
  respondToStep,
  cancelApproval,
  shareWithConsultant,
  shareWithClient,
  resendMagicLink,
  getApprovalState,
} from "../controllers/approvalController";
import { listTags } from "../controllers/tagsController";
import {
  listMembers,
  addMember,
  removeMember,
  removeAllRoles,
} from "../controllers/projectMemberController";
import {
  getFolderMatrix,
  setFolderPermission,
  pushDownPermission,
  toggleInheritance,
  getFilePermissions,
  setFilePermission,
} from "../controllers/permissionController";
import {
  getAuditLog,
  exportAuditCsv,
  exportAuditPdf,
} from "../controllers/auditController";
import {
  listClients,
  inviteClient,
  revokeClient,
} from "../controllers/clientController";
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
    body("workspace").optional().isString().trim(),
  ],
  login
);

router.post(
  "/auth/forgot-password",
  forgotPasswordRateLimiter,
  [
    body("email")
      .isEmail()
      .withMessage("A valid email address is required.")
      .normalizeEmail(),
    body("workspace").optional().isString().trim(),
  ],
  forgotPassword
);

router.post(
  "/auth/reset-password",
  [
    body("token").notEmpty().withMessage("Reset token is required."),
    body("newPassword")
      .isLength({ min: 8 })
      .withMessage("New password must be at least 8 characters."),
  ],
  resetPassword
);

// Complete first-login password change for invited clients (requires temp-password JWT)
router.post(
  "/auth/complete-first-login",
  tenantAuth,
  [
    body("newPassword")
      .isLength({ min: 8 })
      .withMessage("New password must be at least 8 characters."),
  ],
  completeFirstLogin
);

// ── Public config ─────────────────────────────────────────────────────────────

router.get("/config/by-domain/:domain", configByDomain);
router.get("/config/by-slug/:slug", configBySlug);

// ── Dashboard ─────────────────────────────────────────────────────────────────

router.get("/dashboard/summary", tenantAuth, dashboardSummary);

// ── Protected helpers ─────────────────────────────────────────────────────────

router.get("/users", tenantAuth, users);
router.get("/roles", tenantAuth, getRoles);

// ── Tenant custom roles (Role Masters page) ──────────────────────────────────
// GET /roles above stays minimal ({id,name}, Client excluded) for the
// employee-form/project-member dropdowns that already depend on that exact
// shape. /roles/manage returns the fuller row (isSystem, tenantId, etc.) for
// the management page below.
router.get("/roles/manage", tenantAuth, listTenantRoles);

router.post(
  "/roles",
  tenantAuth,
  tenantAdmin,
  [
    body("name")
      .trim()
      .notEmpty()
      .withMessage("Role name is required.")
      .isLength({ max: 100 })
      .withMessage("Role name must be 100 characters or fewer."),
    body("description").optional({ nullable: true }).isLength({ max: 500 }),
  ],
  createTenantRole
);

router.put(
  "/roles/:id",
  tenantAuth,
  tenantAdmin,
  [
    param("id").notEmpty().withMessage("Role ID is required."),
    body("name").optional().trim().notEmpty().isLength({ max: 100 }),
    body("description").optional({ nullable: true }).isLength({ max: 500 }),
  ],
  updateTenantRole
);

router.delete(
  "/roles/:id",
  tenantAuth,
  tenantAdmin,
  [param("id").notEmpty().withMessage("Role ID is required.")],
  removeTenantRole
);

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
    body("assignedPmId").optional({ nullable: true }).isString(),
    body("assignedSaId").optional({ nullable: true }).isString(),
    body("assignedFmId").optional({ nullable: true }).isString(),
    body("consultantId").optional({ nullable: true }).isString(),
    body("consultantEmail").optional({ nullable: true }).isEmail().normalizeEmail(),
    body("clientEmail").optional({ nullable: true }).isEmail().normalizeEmail(),
    body("clientMobile").optional({ nullable: true }).isString(),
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
  tenantAdmin,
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

    body("assignedPmId").optional({ nullable: true }).isString(),
    body("assignedSaId").optional({ nullable: true }).isString(),
    body("assignedFmId").optional({ nullable: true }).isString(),
    body("consultantId").optional({ nullable: true }).isString(),
    body("consultantEmail").optional({ nullable: true }).isEmail().normalizeEmail(),
    body("clientEmail").optional({ nullable: true }).isEmail().normalizeEmail(),
    body("clientMobile").optional({ nullable: true }).isString(),
  ],
  updateProject
);

router.delete(
  "/projects/:id",
  tenantAuth,
  tenantAdmin,
  [param("id").notEmpty().withMessage("Project ID is required.")],
  removeProject
);

// Budget access — restricted to this project's own PM or a tenant admin,
// enforced inside the controller/service (not via route middleware) since it
// depends on this specific project's assignedPmId, not the caller's general
// employee role.
router.patch(
  "/projects/:id/budget-access",
  tenantAuth,
  [
    param("id").notEmpty().withMessage("Project ID is required."),
    body("viewerIds").isArray().withMessage("viewerIds must be an array of user IDs."),
    body("viewerIds.*").isString(),
  ],
  setBudgetAccess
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
  (req: Request, res: Response, next: NextFunction) => {
    // Force tenantId from JWT so tenants can only create templates for themselves
    req.body.tenantId = (req as AuthenticatedRequest).tenantUser!.tenantId;
    createTenantTemplateHandler(req as AuthenticatedRequest, res, next);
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

// ── Document tags ─────────────────────────────────────────────────────────────

router.get("/tags", tenantAuth, listTags);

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
    body("tags").optional().isArray(),
    body("documentType").optional({ nullable: true }).isIn(["DESIGN", "FINANCE"]),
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

// List files (with current version data joined in) — requires canView
router.get("/projects/:projectId/documents/files", tenantAuth, [param("projectId").notEmpty()], getFiles);

// Check if a filename already exists in a folder (before uploading)
router.get(
  "/projects/:projectId/documents/files/check",
  tenantAuth,
  [param("projectId").notEmpty()],
  checkExistingFile
);

// Request presigned upload URL for a new file (version 1) — requires canUpload
router.post(
  "/projects/:projectId/documents/files/upload",
  tenantAuth,
  [
    param("projectId").notEmpty(),
    body("fileName").trim().notEmpty().withMessage("File name is required."),
    body("mimeType").trim().notEmpty().withMessage("MIME type is required."),
    body("folderId").optional({ nullable: true }).isString(),
    body("tags").optional().isArray(),
    body("documentType").optional({ nullable: true }).isIn(["DESIGN", "FINANCE"]),
  ],
  requestUpload
);

// Confirm version 1 upload — must be called after S3 PUT completes
router.post(
  "/projects/:projectId/documents/files/:fileId/confirm",
  tenantAuth,
  [
    param("projectId").notEmpty(),
    param("fileId").notEmpty(),
    body("versionId").notEmpty().withMessage("versionId is required."),
    body("sizeBytes").isInt({ min: 0 }).withMessage("sizeBytes must be a non-negative integer."),
  ],
  confirmUpload
);

// File detail — returns file metadata, all versions, and full approval history
router.get(
  "/projects/:projectId/documents/files/:fileId",
  tenantAuth,
  [param("projectId").notEmpty(), param("fileId").notEmpty()],
  getFileDetail
);

// Delete file (all versions) — requires canUpload
router.delete(
  "/projects/:projectId/documents/files/:fileId",
  tenantAuth,
  [param("projectId").notEmpty(), param("fileId").notEmpty()],
  deleteFile
);

// Inline view URL for current version — requires canView (opens in browser tab)
router.get(
  "/projects/:projectId/documents/files/:fileId/view",
  tenantAuth,
  [param("projectId").notEmpty(), param("fileId").notEmpty()],
  getViewUrl
);

// Download URL for current version — requires canDownload (forces browser download)
router.get(
  "/projects/:projectId/documents/files/:fileId/download",
  tenantAuth,
  [param("projectId").notEmpty(), param("fileId").notEmpty()],
  getDownloadUrl
);

// Request upload URL for a new version of an existing file — requires canUpload
router.post(
  "/projects/:projectId/documents/files/:fileId/new-version-url",
  tenantAuth,
  [
    param("projectId").notEmpty(),
    param("fileId").notEmpty(),
    body("mimeType").trim().notEmpty().withMessage("MIME type is required."),
  ],
  requestNewVersionUpload
);

// Confirm new version upload
router.post(
  "/projects/:projectId/documents/files/:fileId/confirm-new-version",
  tenantAuth,
  [
    param("projectId").notEmpty(),
    param("fileId").notEmpty(),
    body("versionId").notEmpty().withMessage("versionId is required."),
    body("sizeBytes").isInt({ min: 0 }).withMessage("sizeBytes must be a non-negative integer."),
  ],
  confirmNewVersionUpload
);

// Restore an older version (copies S3 object, creates new version entry)
router.post(
  "/projects/:projectId/documents/files/:fileId/restore-version",
  tenantAuth,
  [
    param("projectId").notEmpty(),
    param("fileId").notEmpty(),
    body("versionId").notEmpty().withMessage("versionId of the version to restore is required."),
  ],
  restoreVersion
);

// ── Approval workflow ─────────────────────────────────────────────────────────

const fileBase = "/projects/:projectId/documents/files/:fileId";

// Start approval workflow — uploader or any canUpload user
router.post(`${fileBase}/request-approval`, tenantAuth, [param("projectId").notEmpty(), param("fileId").notEmpty()], requestApproval);

// Approve or reject the current pending step (internal portal)
router.post(
  `${fileBase}/respond`,
  tenantAuth,
  [
    param("projectId").notEmpty(),
    param("fileId").notEmpty(),
    body("decision").isIn(["APPROVE", "REJECT"]).withMessage("decision must be APPROVE or REJECT."),
    body("comment").optional({ nullable: true }).isString(),
  ],
  respondToStep
);

// Cancel an active approval (PM, admin, or original uploader)
router.post(`${fileBase}/cancel-approval`, tenantAuth, [param("projectId").notEmpty(), param("fileId").notEmpty()], cancelApproval);

// PM: share with consultant after SA approves
router.post(`${fileBase}/share-consultant`, tenantAuth, [param("projectId").notEmpty(), param("fileId").notEmpty()], shareWithConsultant);

// PM: share with client (after SA or consultant approves)
router.post(`${fileBase}/share-client`, tenantAuth, [param("projectId").notEmpty(), param("fileId").notEmpty()], shareWithClient);

// PM: resend the magic link to consultant or client
router.post(`${fileBase}/resend-link`, tenantAuth, [param("projectId").notEmpty(), param("fileId").notEmpty()], resendMagicLink);

// Get approval history for a file version
router.get(
  `${fileBase}/approval-state`,
  tenantAuth,
  [param("projectId").notEmpty(), param("fileId").notEmpty()],
  getApprovalState
);

// ── Project Members (role-based) ──────────────────────────────────────────────

// List — grouped by user with all their roles
router.get(
  "/projects/:projectId/members",
  tenantAuth,
  [param("projectId").notEmpty()],
  listMembers
);

// Add — assigns a specific role to a user on this project
router.post(
  "/projects/:projectId/members",
  tenantAuth,
  adminOrPM,
  [
    param("projectId").notEmpty(),
    body("userId").notEmpty().withMessage("User ID is required."),
    body("roleId").notEmpty().withMessage("Role ID is required."),
  ],
  addMember
);

// Remove one role assignment
router.delete(
  "/projects/:projectId/members/:memberId",
  tenantAuth,
  adminOrPM,
  [param("projectId").notEmpty(), param("memberId").notEmpty()],
  removeMember
);

// Remove all role assignments for a user
router.delete(
  "/projects/:projectId/members/users/:userId/all",
  tenantAuth,
  adminOrPM,
  [param("projectId").notEmpty(), param("userId").notEmpty()],
  removeAllRoles
);

// ── Folder permissions ────────────────────────────────────────────────────────

const folderBase = "/projects/:projectId/documents/folders/:folderId";

// Read the permission matrix (all roles + raw + resolved) — any authenticated member
router.get(`${folderBase}/permissions`, tenantAuth, [param("projectId").notEmpty(), param("folderId").notEmpty()], getFolderMatrix);

// Set permission for one role — admin or PM only
router.post(
  `${folderBase}/permissions`,
  tenantAuth,
  adminOrPM,
  [
    param("projectId").notEmpty(),
    param("folderId").notEmpty(),
    body("roleId").notEmpty().withMessage("Role ID is required."),
    body("permission")
      .isIn(["NOT_SET", "NONE", "VIEWER", "FULL"])
      .withMessage("Permission must be NOT_SET, NONE, VIEWER, or FULL."),
  ],
  setFolderPermission
);

// Bulk push-down — admin or PM only
router.post(
  `${folderBase}/push-down`,
  tenantAuth,
  adminOrPM,
  [
    param("projectId").notEmpty(),
    param("folderId").notEmpty(),
    body("roleId").notEmpty().withMessage("Role ID is required."),
    body("permission")
      .isIn(["NOT_SET", "NONE", "VIEWER", "FULL"])
      .withMessage("Permission must be NOT_SET, NONE, VIEWER, or FULL."),
    body("excludeFolderIds").optional().isArray(),
  ],
  pushDownPermission
);

// Toggle stopInheritance — admin or PM only
router.patch(
  `${folderBase}/inheritance`,
  tenantAuth,
  adminOrPM,
  [
    param("projectId").notEmpty(),
    param("folderId").notEmpty(),
    body("stopInheritance").isBoolean().withMessage("stopInheritance must be a boolean."),
  ],
  toggleInheritance
);

// ── File permissions ──────────────────────────────────────────────────────────

const filePermBase = "/projects/:projectId/documents/files/:fileId";

// Read file permission rows — any authenticated member
router.get(`${filePermBase}/permissions`, tenantAuth, [param("projectId").notEmpty(), param("fileId").notEmpty()], getFilePermissions);

// Set file permission for one role — admin or PM only
router.post(
  `${filePermBase}/permissions`,
  tenantAuth,
  adminOrPM,
  [
    param("projectId").notEmpty(),
    param("fileId").notEmpty(),
    body("roleId").notEmpty().withMessage("Role ID is required."),
    body("permission")
      .isIn(["NOT_SET", "NONE", "VIEWER", "FULL"])
      .withMessage("Permission must be NOT_SET, NONE, VIEWER, or FULL."),
  ],
  setFilePermission
);

// ── Permission audit log ──────────────────────────────────────────────────────

router.get("/projects/:projectId/audit", tenantAuth, [param("projectId").notEmpty()], getAuditLog);
router.get("/projects/:projectId/audit/export/csv", tenantAuth, [param("projectId").notEmpty()], exportAuditCsv);
router.get("/projects/:projectId/audit/export/pdf", tenantAuth, [param("projectId").notEmpty()], exportAuditPdf);

// ── Client invitations ────────────────────────────────────────────────────────

// List invitations — any project member (admin or PM via adminOrPM + fallback below)
router.get("/projects/:projectId/clients", tenantAuth, [param("projectId").notEmpty()], listClients);

// Invite — admin or PM only
router.post(
  "/projects/:projectId/clients/invite",
  tenantAuth,
  adminOrPM,
  [
    param("projectId").notEmpty(),
    body("email").isEmail().withMessage("A valid email is required.").normalizeEmail(),
    body("name").trim().notEmpty().withMessage("Client name is required."),
    body("expiresInHours").optional().isInt({ min: 1, max: 720 }).withMessage("expiresInHours must be between 1 and 720."),
  ],
  inviteClient
);

// Revoke — admin or PM only
router.delete(
  "/projects/:projectId/clients/:invitationId",
  tenantAuth,
  adminOrPM,
  [param("projectId").notEmpty(), param("invitationId").notEmpty()],
  revokeClient
);

export default router;
