/**
 * src/middleware/errorHandler.ts
 *
 * Global Express error-handling middleware.
 *
 * Catches all errors forwarded via `next(error)` and returns a consistent
 * ApiError envelope so clients always receive the same shape on failure.
 *
 * Must be registered LAST in the middleware chain (after all routes).
 */

import { Request, Response, NextFunction } from "express";
import { ApiError } from "../types";

/**
 * Custom application error class.
 *
 * Use this instead of throwing plain `Error` objects so that the
 * errorHandler can extract a meaningful HTTP status code and error code.
 *
 * @example
 *   throw new AppError(404, "NOT_FOUND", "Tenant not found");
 */
export class AppError extends Error {
  /** HTTP status code to send in the response (e.g. 400, 404, 409). */
  public readonly statusCode: number;

  /** Machine-readable error code used by clients (e.g. "INVALID_CREDENTIALS"). */
  public readonly code: string;

  /**
   * @param statusCode - HTTP status code.
   * @param code       - Machine-readable error code string.
   * @param message    - Human-readable description.
   */
  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    // Maintains proper stack trace in V8
    Object.setPrototypeOf(this, AppError.prototype);
  }
}

/**
 * Express error-handling middleware.
 *
 * Intercepts any error passed to `next(err)` and formats it into a
 * standard ApiError response. Unknown errors become 500 Internal Server Errors.
 *
 * @param err  - The error object (may be an AppError or any unknown error).
 * @param req  - The Express request (unused but required by Express's signature).
 * @param res  - The Express response used to send the error payload.
 * @param next - The next middleware (unused but required by Express's signature).
 */
export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  next: NextFunction
): void {
  // Determine status code and error details based on error type
  let statusCode = 500;
  let code = "INTERNAL_SERVER_ERROR";
  let message = "An unexpected error occurred.";

  if (err instanceof AppError) {
    // Known application error — use its properties directly
    statusCode = err.statusCode;
    code = err.code;
    message = err.message;
  } else if (err instanceof Error) {
    // Unexpected JS error — log it but return generic message to client
    console.error("[ErrorHandler] Unhandled error:", err);
  } else {
    console.error("[ErrorHandler] Unknown throw:", err);
  }

  const body: ApiError = {
    success: false,
    error: { code, message },
  };

  res.status(statusCode).json(body);
}
