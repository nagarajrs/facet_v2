/**
 * src/controllers/taskController.ts
 *
 * Route handlers for task management endpoints.
 * RBAC (admin-or-PM for mutations; all authenticated for reads) is enforced
 * by middleware before these handlers run.
 */

import { Response, NextFunction } from "express";
import { validationResult } from "express-validator";
import { AuthenticatedRequest, ApiSuccess } from "../types";
import { AppError } from "../middleware/errorHandler";
import * as taskService from "../services/taskService";

/**
 * GET /api/tenant/tasks
 * Returns a paginated list of tasks for the authenticated tenant.
 * Optional query params: projectId, status, priority, search, page, limit.
 */
export async function list(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { projectId, status, priority, search, assignedToId, pmId, clientName, page, limit } = req.query as Record<string, string>;

    const result = await taskService.listTasks(req.tenantUser.tenantSlug, {
      projectId: projectId || undefined,
      status: status || undefined,
      priority: priority || undefined,
      search: search || undefined,
      assignedToId: assignedToId || undefined,
      pmId: pmId || undefined,
      clientName: clientName || undefined,
      page: page ? parseInt(page, 10) : 1,
      limit: limit ? parseInt(limit, 10) : 20,
    });

    const response: ApiSuccess<typeof result> = {
      success: true,
      data: result,
      message: "Tasks retrieved.",
    };

    res.status(200).json(response);
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/tenant/tasks
 * Creates a new task. Requires admin or Project Manager role.
 */
export async function create(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return next(
        new AppError(400, "VALIDATION_ERROR", errors.array()[0].msg as string)
      );
    }

    const task = await taskService.createTask(
      req.tenantUser.tenantSlug,
      req.body,
      req.tenantUser.userId
    );

    const response: ApiSuccess<typeof task> = {
      success: true,
      data: task,
      message: "Task created successfully.",
    };

    res.status(201).json(response);
  } catch (error) {
    next(error);
  }
}

/**
 * PUT /api/tenant/tasks/:id
 * Updates an existing task. Requires admin or Project Manager role.
 */
export async function update(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return next(
        new AppError(400, "VALIDATION_ERROR", errors.array()[0].msg as string)
      );
    }

    const task = await taskService.updateTask(
      req.tenantUser.tenantSlug,
      req.params.id,
      req.body
    );

    const response: ApiSuccess<typeof task> = {
      success: true,
      data: task,
      message: "Task updated successfully.",
    };

    res.status(200).json(response);
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/tenant/tasks/:id
 * Permanently deletes a task. Requires admin or Project Manager role.
 */
export async function remove(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return next(
        new AppError(400, "VALIDATION_ERROR", errors.array()[0].msg as string)
      );
    }

    await taskService.deleteTask(req.tenantUser.tenantSlug, req.params.id);

    const response: ApiSuccess<null> = {
      success: true,
      data: null,
      message: "Task deleted successfully.",
    };

    res.status(200).json(response);
  } catch (error) {
    next(error);
  }
}
