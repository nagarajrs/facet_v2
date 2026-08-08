/**
 * src/middleware/rateLimiters.ts
 *
 * Per-endpoint rate limiters for public, unauthenticated routes that are
 * otherwise exposed to enumeration or spam. Currently only the password
 * reset request endpoint needs one — the confirm endpoint is already
 * protected by 256 bits of token entropy, so it isn't limited here.
 */

import rateLimit from "express-rate-limit";
import { ApiError } from "../types";

const RATE_LIMIT_ERROR: ApiError = {
  success: false,
  error: {
    code: "RATE_LIMITED",
    message: "Too many requests. Please try again later.",
  },
};

export const forgotPasswordRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json(RATE_LIMIT_ERROR);
  },
});
