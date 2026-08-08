/**
 * src/controllers/projectController.ts
 *
 * Request handlers for project management in the tenant portal.
 *
 * Routes handled:
 *   GET    /api/tenant/projects         – List projects (paginated)
 *   POST   /api/tenant/projects         – Create a project
 *   GET    /api/tenant/projects/:id     – Get a single project
 *   PUT    /api/tenant/projects/:id     – Update a project
 *   DELETE /api/tenant/projects/:id     – Delete a project
 *
 * The tenant context (slug, tenantId) is read from req.tenantUser, which is
 * attached by the requireTenantAuth middleware before these handlers run.
 */

import { Response, NextFunction } from "express";
import { validationResult } from "express-validator";
import {
  listProjects,
  getProjectById,
  createProject,
  updateProject,
  deleteProject,
  setBudgetViewers,
  maskBudgetForViewer,
} from "../services/projectService";
import { AppError } from "../middleware/errorHandler";
import { AuthenticatedRequest } from "../types";

/**
 * GET /api/tenant/projects
 */
export async function list(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { tenantSlug, userId, isAdmin } = req.tenantUser;
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(
      100,
      Math.max(1, parseInt(req.query.limit as string) || 20)
    );
    const search = (req.query.search as string)?.trim() || undefined;

    const result = await listProjects(tenantSlug, page, limit, search);
    const projects = result.projects.map((p) => maskBudgetForViewer(p, userId, isAdmin));
    res.status(200).json({
      success: true,
      data: { ...result, projects, page, limit },
      message: "Projects retrieved.",
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/tenant/projects/:id
 */
export async function getById(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return next(
      new AppError(400, "VALIDATION_ERROR", errors.array()[0].msg as string)
    );
  }

  try {
    const { tenantSlug, userId, isAdmin } = req.tenantUser;
    const project = await getProjectById(tenantSlug, req.params.id);
    const data = maskBudgetForViewer(project, userId, isAdmin);
    res.status(200).json({ success: true, data, message: "Project retrieved." });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/tenant/projects
 */
export async function create(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return next(
      new AppError(400, "VALIDATION_ERROR", errors.array()[0].msg as string)
    );
  }

  try {
    const { tenantSlug } = req.tenantUser;
    const data = await createProject(tenantSlug, req.body);
    res.status(201).json({ success: true, data, message: "Project created." });
  } catch (error) {
    next(error);
  }
}

/**
 * PUT /api/tenant/projects/:id
 */
export async function update(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return next(
      new AppError(400, "VALIDATION_ERROR", errors.array()[0].msg as string)
    );
  }

  try {
    const { tenantSlug } = req.tenantUser;
    const data = await updateProject(tenantSlug, req.params.id, req.body);
    res.status(200).json({ success: true, data, message: "Project updated." });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/tenant/projects/:id/budget-access
 *
 * Replaces the set of users explicitly granted budget visibility. Restricted
 * to the project's own PM or a tenant admin — enforced inside the service,
 * not via route middleware, since it depends on this specific project's
 * assignedPmId rather than the caller's general employee role.
 */
export async function setBudgetAccess(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return next(
      new AppError(400, "VALIDATION_ERROR", errors.array()[0].msg as string)
    );
  }

  try {
    const { tenantSlug, userId, isAdmin } = req.tenantUser;
    const { viewerIds } = req.body as { viewerIds: string[] };
    const project = await setBudgetViewers(tenantSlug, req.params.id, viewerIds, userId, isAdmin);
    const data = maskBudgetForViewer(project, userId, isAdmin);
    res.status(200).json({ success: true, data, message: "Budget access updated." });
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/tenant/projects/:id
 */
export async function remove(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return next(
      new AppError(400, "VALIDATION_ERROR", errors.array()[0].msg as string)
    );
  }

  try {
    const { tenantSlug } = req.tenantUser;
    await deleteProject(tenantSlug, req.params.id);
    res.status(200).json({ success: true, data: null, message: "Project deleted." });
  } catch (error) {
    next(error);
  }
}
