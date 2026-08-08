/**
 * src/controllers/employeeController.ts
 *
 * Route handlers for tenant employee management endpoints.
 * RBAC (admin-only vs admin-or-HR) is enforced by middleware before these
 * handlers are reached — controllers only handle service calls and responses.
 */

import { Response, NextFunction } from "express";
import { validationResult } from "express-validator";
import { AuthenticatedRequest, ApiSuccess } from "../types";
import { AppError } from "../middleware/errorHandler";
import * as employeeService from "../services/employeeService";

/**
 * GET /api/tenant/employees
 * Returns all employees (active and inactive) for the authenticated tenant.
 */
export async function list(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const employees = await employeeService.listEmployees(req.tenantUser.tenantId);

    const response: ApiSuccess<typeof employees> = {
      success: true,
      data: employees,
      message: "Employees retrieved.",
    };

    res.status(200).json(response);
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/tenant/employees
 * Creates a new employee account in the authenticated tenant.
 * Requires admin or HR Manager role (enforced by requireAdminOrHR middleware).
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

    const employee = await employeeService.createEmployee(
      req.tenantUser.tenantId,
      req.body,
      req.tenantUser.isAdmin
    );

    const response: ApiSuccess<typeof employee> = {
      success: true,
      data: employee,
      message: "Employee created successfully.",
    };

    res.status(201).json(response);
  } catch (error) {
    next(error);
  }
}

/**
 * PUT /api/tenant/employees/:id
 * Updates an existing employee's details.
 * Requires admin or HR Manager role.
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

    const employee = await employeeService.updateEmployee(
      req.tenantUser.tenantId,
      req.params.id,
      req.body,
      req.tenantUser.isAdmin,
      req.tenantUser.userId
    );

    const response: ApiSuccess<typeof employee> = {
      success: true,
      data: employee,
      message: "Employee updated successfully.",
    };

    res.status(200).json(response);
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/tenant/employees/:id/status
 * Activates or deactivates an employee account.
 * Requires admin or HR Manager role.
 * A user cannot deactivate their own account.
 */
export async function toggleStatus(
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

    const employee = await employeeService.toggleEmployeeStatus(
      req.tenantUser.tenantId,
      req.params.id,
      req.body.isActive,
      req.tenantUser.userId
    );

    const response: ApiSuccess<typeof employee> = {
      success: true,
      data: employee,
      message: `Employee ${employee.isActive ? "activated" : "deactivated"} successfully.`,
    };

    res.status(200).json(response);
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/tenant/roles
 * Returns all platform roles for the employee form's role selector.
 */
export async function getRoles(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const roleList = await employeeService.listRoles(req.tenantUser!.tenantId);

    const response: ApiSuccess<typeof roleList> = {
      success: true,
      data: roleList,
      message: "Roles retrieved.",
    };

    res.status(200).json(response);
  } catch (error) {
    next(error);
  }
}
