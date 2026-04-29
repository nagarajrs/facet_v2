/**
 * src/controllers/roleController.ts
 *
 * Request handlers for the role management endpoints.
 * All routes require admin authentication (enforced at the router level).
 */

import { Response, NextFunction } from "express";
import { validationResult } from "express-validator";
import * as roleService from "../services/roleService";
import { AppError } from "../middleware/errorHandler";
import { AuthenticatedRequest, ApiSuccess } from "../types";

/**
 * GET /api/roles
 *
 * Returns all roles ordered with system roles first, then alphabetically.
 *
 * @param req  - Authenticated request (no params needed).
 * @param res  - Returns the roles array.
 * @param next - Forwards errors to the global error handler.
 */
export async function list(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const roles = await roleService.listRoles();

    const response: ApiSuccess<typeof roles> = {
      success: true,
      data: roles,
      message: "Roles retrieved.",
    };

    res.status(200).json(response);
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/roles/:id
 *
 * Returns a single role by its CUID.
 *
 * @param req  - Route param `id` is the role's CUID.
 * @param res  - Returns the role record.
 * @param next - Forwards 404 / other errors.
 */
export async function getById(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const role = await roleService.getRoleById(req.params.id);

    const response: ApiSuccess<typeof role> = {
      success: true,
      data: role,
      message: "Role retrieved.",
    };

    res.status(200).json(response);
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/roles
 *
 * Creates a new custom role.
 *
 * Body: { name: string; description?: string }
 *
 * @param req  - Must contain a valid CreateRoleDto in the request body.
 * @param res  - Returns the newly created role with HTTP 201.
 * @param next - Forwards validation / 409 errors.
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

    const role = await roleService.createRole(req.body);

    const response: ApiSuccess<typeof role> = {
      success: true,
      data: role,
      message: "Role created successfully.",
    };

    res.status(201).json(response);
  } catch (error) {
    next(error);
  }
}

/**
 * PUT /api/roles/:id
 *
 * Updates a role's name or description.
 * The isSystem flag cannot be modified via the API.
 *
 * @param req  - Route param `id` + partial role fields in body.
 * @param res  - Returns the updated role record.
 * @param next - Forwards errors.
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

    const role = await roleService.updateRole(req.params.id, req.body);

    const response: ApiSuccess<typeof role> = {
      success: true,
      data: role,
      message: "Role updated successfully.",
    };

    res.status(200).json(response);
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/roles/:id
 *
 * Permanently deletes a custom role.
 * Returns 403 if the role is a system role.
 *
 * @param req  - Route param `id` is the role's CUID.
 * @param res  - Returns HTTP 204 No Content on success.
 * @param next - Forwards 403 / 404 errors.
 */
export async function remove(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    await roleService.deleteRole(req.params.id);
    res.status(204).send();
  } catch (error) {
    next(error);
  }
}
