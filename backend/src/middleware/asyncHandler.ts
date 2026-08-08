/**
 * src/middleware/asyncHandler.ts
 *
 * Wraps an async Express route handler so a rejected promise (e.g. an
 * AppError thrown after an `await`) is forwarded to `next(err)` instead of
 * becoming an unhandled promise rejection.
 *
 * Express 4 does not await route handlers or catch their rejections — a
 * controller that throws without an explicit try/catch leaves the request
 * hanging forever (the client never gets a response) while the rejection
 * is only ever logged by server.ts's `process.on("unhandledRejection", ...)`.
 * Wrap every async controller export with this instead of hand-writing
 * try/catch in each one.
 */

import { Request, Response, NextFunction } from "express";

type AsyncRequestHandler = (
  req: Request,
  res: Response,
  next: NextFunction
) => Promise<void>;

export function asyncHandler(fn: AsyncRequestHandler) {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
