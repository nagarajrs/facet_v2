/**
 * src/controllers/pricingController.ts
 *
 * Route handler functions for pricing plan management endpoints.
 * All routes require admin authentication (enforced at the router level).
 */

import { Response, NextFunction } from "express";
import { validationResult } from "express-validator";
import * as pricingService from "../services/pricingService";
import { AppError } from "../middleware/errorHandler";
import { AuthenticatedRequest, ApiSuccess } from "../types";

/**
 * GET /api/pricing
 *
 * Returns all pricing plans.
 * By default only active plans are returned; pass ?includeInactive=true
 * to also include deactivated plans.
 *
 * Query params:
 *   includeInactive {boolean} Include deactivated plans (default: false)
 *
 * @param req  - Authenticated request with optional query params.
 * @param res  - Returns array of pricing plans with tenant counts.
 * @param next - Forwards errors to the error handler.
 */
export async function list(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const includeInactive = req.query.includeInactive === "true";
    const plans = await pricingService.listPricingPlans(includeInactive);

    const response: ApiSuccess<typeof plans> = {
      success: true,
      data: plans,
      message: "Pricing plans retrieved.",
    };

    res.status(200).json(response);
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/pricing/:id
 *
 * Returns the full record for a single pricing plan.
 *
 * @param req  - Route param `id` is the plan's CUID.
 * @param res  - Returns the pricing plan record with tenant count.
 * @param next - Forwards 404 / other errors to the error handler.
 */
export async function getById(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const plan = await pricingService.getPricingPlanById(req.params.id);

    const response: ApiSuccess<typeof plan> = {
      success: true,
      data: plan,
      message: "Pricing plan retrieved.",
    };

    res.status(200).json(response);
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/pricing
 *
 * Creates a new pricing plan.
 *
 * Body: CreatePricingPlanDto — see src/types/index.ts
 *
 * @param req  - Must contain a valid CreatePricingPlanDto in body.
 * @param res  - Returns the new plan with HTTP 201.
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

    const plan = await pricingService.createPricingPlan(req.body);

    const response: ApiSuccess<typeof plan> = {
      success: true,
      data: plan,
      message: "Pricing plan created successfully.",
    };

    res.status(201).json(response);
  } catch (error) {
    next(error);
  }
}

/**
 * PUT /api/pricing/:id
 *
 * Updates an existing pricing plan.
 * Partial update — only supplied fields are changed.
 *
 * Body: UpdatePricingPlanDto — see src/types/index.ts
 *
 * @param req  - Route param `id` + partial UpdatePricingPlanDto in body.
 * @param res  - Returns the updated plan record.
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

    const plan = await pricingService.updatePricingPlan(req.params.id, req.body);

    const response: ApiSuccess<typeof plan> = {
      success: true,
      data: plan,
      message: "Pricing plan updated successfully.",
    };

    res.status(200).json(response);
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/pricing/:id/deactivate
 *
 * Soft-deletes a pricing plan by marking it inactive.
 * Existing tenant subscriptions are not affected.
 *
 * @param req  - Route param `id` is the plan's CUID.
 * @param res  - Returns the deactivated plan record.
 * @param next - Forwards errors to the error handler.
 */
export async function deactivate(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const plan = await pricingService.deactivatePricingPlan(req.params.id);

    const response: ApiSuccess<typeof plan> = {
      success: true,
      data: plan,
      message: "Pricing plan deactivated.",
    };

    res.status(200).json(response);
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/pricing/:id
 *
 * Permanently deletes a pricing plan.
 * Blocked if any tenants are subscribed — use deactivate instead.
 *
 * @param req  - Route param `id` is the plan's CUID.
 * @param res  - Returns HTTP 204 No Content on success.
 * @param next - Forwards 404 / 409 errors to the error handler.
 */
export async function remove(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    await pricingService.deletePricingPlan(req.params.id);
    res.status(204).send();
  } catch (error) {
    next(error);
  }
}
