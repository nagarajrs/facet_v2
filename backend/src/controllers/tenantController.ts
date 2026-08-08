/**
 * src/controllers/tenantController.ts
 *
 * Route handler functions for tenant management endpoints.
 * All routes require admin authentication (enforced at the router level).
 */

import { Response, NextFunction } from "express";
import { validationResult } from "express-validator";
import * as tenantService from "../services/tenantService";
import { AppError } from "../middleware/errorHandler";
import { AuthenticatedRequest, ApiSuccess } from "../types";
import { TenantStatus } from "../db/schema";

/**
 * GET /api/tenants
 *
 * Returns a paginated list of all tenants.
 * Supports optional filtering via the `search` query parameter.
 *
 * Query params:
 *   page   {number} Page number (default: 1)
 *   limit  {number} Records per page (default: 20, max: 100)
 *   search {string} Optional search string (name, email, or slug)
 *
 * @param req  - Authenticated request with optional query params.
 * @param res  - Returns paginated tenant list with total count.
 * @param next - Forwards errors to the global error handler.
 */
export async function list(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const page = parseInt((req.query.page as string) || "1", 10);
    const limit = parseInt((req.query.limit as string) || "20", 10);
    const search = (req.query.search as string) || undefined;

    const result = await tenantService.listTenants(page, limit, search);

    const response: ApiSuccess<typeof result> = {
      success: true,
      data: result,
      message: "Tenants retrieved.",
    };

    res.status(200).json(response);
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/tenants/:id
 *
 * Returns the full record for a single tenant.
 *
 * @param req  - Route param `id` is the tenant's CUID.
 * @param res  - Returns the tenant record with its pricing plan.
 * @param next - Forwards 404 / other errors to the error handler.
 */
export async function getById(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const tenant = await tenantService.getTenantById(req.params.id);

    const response: ApiSuccess<typeof tenant> = {
      success: true,
      data: tenant,
      message: "Tenant retrieved.",
    };

    res.status(200).json(response);
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/tenants
 *
 * Creates a new tenant (architectural firm).
 *
 * Body: CreateTenantDto — see src/types/index.ts
 *
 * @param req  - Must contain a valid CreateTenantDto in the request body.
 * @param res  - Returns the newly created tenant with HTTP 201.
 * @param next - Forwards validation / service errors to the error handler.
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

    const tenant = await tenantService.createTenant(req.body);

    const response: ApiSuccess<typeof tenant> = {
      success: true,
      data: tenant,
      message: "Tenant created successfully.",
    };

    res.status(201).json(response);
  } catch (error) {
    next(error);
  }
}

/**
 * PUT /api/tenants/:id
 *
 * Updates an existing tenant's mutable fields.
 * Partial update — only supplied fields are changed.
 *
 * Body: UpdateTenantDto — see src/types/index.ts
 *
 * @param req  - Route param `id` + partial UpdateTenantDto in body.
 * @param res  - Returns the updated tenant record.
 * @param next - Forwards errors to the error handler.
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

    const tenant = await tenantService.updateTenant(req.params.id, req.body);

    const response: ApiSuccess<typeof tenant> = {
      success: true,
      data: tenant,
      message: "Tenant updated successfully.",
    };

    res.status(200).json(response);
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/tenants/:id/status
 *
 * Changes the lifecycle status of a tenant (e.g. ACTIVE → SUSPENDED).
 *
 * Body: { status: TenantStatus }
 *
 * @param req  - Route param `id` + `{ status }` in body.
 * @param res  - Returns the updated tenant record.
 * @param next - Forwards errors to the error handler.
 */
export async function updateStatus(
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

    const status = req.body.status as TenantStatus;
    const tenant = await tenantService.updateTenantStatus(req.params.id, status);

    const response: ApiSuccess<typeof tenant> = {
      success: true,
      data: tenant,
      message: `Tenant status updated to ${status}.`,
    };

    res.status(200).json(response);
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/tenants/:id/admin
 *
 * Returns the admin user record (name + email only) for a tenant.
 * Used by the Edit Tenant modal to pre-fill the admin credentials section.
 *
 * @param req  - Route param `id` is the tenant's primary key.
 * @param res  - Returns { id, name, email } of the admin user.
 * @param next - Forwards errors to the error handler.
 */
export async function getAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const admin = await tenantService.getTenantAdmin(req.params.id);

    const response: ApiSuccess<typeof admin> = {
      success: true,
      data: admin,
      message: "Admin user retrieved.",
    };

    res.status(200).json(response);
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/tenants/:id/request-deletion
 *
 * SUSPENDED → PENDING_DELETION. Requires the operator to type the tenant's
 * exact slug in the body to confirm. Starts the 30-day grace period.
 *
 * Body: { slug: string }
 */
export async function requestDeletion(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return next(new AppError(400, "VALIDATION_ERROR", errors.array()[0].msg as string));
    }

    const tenant = await tenantService.enterPendingDeletion(
      req.params.id,
      req.body.slug,
      req.admin!.adminId
    );

    res.status(200).json({ success: true, data: tenant, message: "Tenant scheduled for deletion." });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/tenants/:id/cancel-deletion
 *
 * PENDING_DELETION → SUSPENDED. No extra confirmation required.
 */
export async function cancelDeletion(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const tenant = await tenantService.cancelPendingDeletion(req.params.id, req.admin!.adminId);
    res.status(200).json({ success: true, data: tenant, message: "Deletion cancelled." });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/tenants/:id/purge
 *
 * Executes the actual purge (drops the tenant's Postgres schema + deletes
 * its S3 objects), tombstoning the tenants row as DELETED. Requires the
 * operator to type the tenant's exact slug to confirm. Normally requires the
 * tenant to be PENDING_DELETION with its 30-day grace period elapsed
 * (readyToPurge); pass skipGracePeriod: true for the GDPR erasure fast lane.
 *
 * Body: { slug: string, skipGracePeriod?: boolean, reason?: string }
 */
export async function purge(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return next(new AppError(400, "VALIDATION_ERROR", errors.array()[0].msg as string));
    }

    await tenantService.purgeTenant(req.params.id, req.body.slug, {
      skipGracePeriod: req.body.skipGracePeriod === true,
      reason: req.body.reason,
      actorAdminId: req.admin!.adminId,
    });

    res.status(204).send();
  } catch (error) {
    next(error);
  }
}
