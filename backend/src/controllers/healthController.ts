/**
 * src/controllers/healthController.ts
 *
 * Handler for GET /api/health — no authentication required.
 */

import { Request, Response, NextFunction } from "express";
import { getHealth } from "../services/healthService";

export async function health(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const report = await getHealth();
    const httpStatus = report.overall === "down" ? 503 : 200;
    res.status(httpStatus).json({ success: true, data: report });
  } catch (error) {
    next(error);
  }
}
