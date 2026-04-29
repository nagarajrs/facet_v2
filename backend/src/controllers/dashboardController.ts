/**
 * src/controllers/dashboardController.ts
 *
 * Handler for GET /api/tenant/dashboard/summary.
 */

import { Response, NextFunction } from "express";
import { AuthenticatedRequest, ApiSuccess } from "../types";
import * as dashboardService from "../services/dashboardService";

export async function summary(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const result = await dashboardService.getSummary(
      req.tenantUser.tenantSlug,
      req.tenantUser.tenantId
    );

    const response: ApiSuccess<typeof result> = {
      success: true,
      data: result,
      message: "Dashboard summary retrieved.",
    };

    res.status(200).json(response);
  } catch (error) {
    next(error);
  }
}
