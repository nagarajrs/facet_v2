/**
 * src/app.ts
 *
 * Express application factory.
 *
 * Configures and returns the Express app with all middleware and routes
 * registered in the correct order. Kept separate from server.ts so that
 * the app can be imported in tests without starting an HTTP server.
 */

import express, { Application, Request, Response, NextFunction } from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import swaggerUi from "swagger-ui-express";
import YAML from "js-yaml";
import fs from "fs";
import path from "path";
import { env } from "./config/env";
import routes from "./routes";
import { errorHandler } from "./middleware/errorHandler";

/**
 * Loads and parses the OpenAPI specification from the YAML file.
 *
 * The file lives at src/docs/swagger.yaml relative to this file.
 * __dirname resolves to:
 *   - Development (ts-node-dev): /app/src
 *   - Production (compiled):     /app/dist
 * The Dockerfile copies swagger.yaml into dist/docs/ during the build stage
 * so the path is consistent in both environments.
 */
const swaggerSpec = YAML.load(
  fs.readFileSync(path.join(__dirname, "docs", "swagger.yaml"), "utf8")
) as Record<string, unknown>;

/**
 * Creates and configures the Express application.
 *
 * Middleware registration order is intentional:
 *   1. Security headers (helmet)
 *   2. CORS (must come before routes)
 *   3. Request logging (morgan)
 *   4. Body parsing
 *   5. API routes
 *   6. 404 handler
 *   7. Global error handler (must be last)
 *
 * @returns Configured Express Application instance.
 */
export function createApp(): Application {
  const app = express();

  // ── Security headers ──────────────────────────────────────────────────────
  // Sets various HTTP headers to protect against common web vulnerabilities.
  app.use(helmet());

  // ── CORS ──────────────────────────────────────────────────────────────────
  // Allow requests from both the admin console and the tenant portal.
  // In production these should be the public URLs of each frontend container.
  app.use(
    cors({
      origin: [env.FRONTEND_URL, env.TENANT_APP_URL],
      credentials: true,                // Allow cookies / Authorization headers
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
    })
  );

  // ── Request logging ───────────────────────────────────────────────────────
  // Uses 'dev' format in development (coloured, compact) and 'combined'
  // (Apache-style) in production for log aggregators.
  app.use(morgan(env.NODE_ENV === "production" ? "combined" : "dev"));

  // ── Body parsing ──────────────────────────────────────────────────────────
  // Parse incoming JSON bodies up to 1MB.
  app.use(express.json({ limit: "1mb" }));

  // Parse URL-encoded bodies (for potential form submissions).
  app.use(express.urlencoded({ extended: true }));

  // ── Health check ──────────────────────────────────────────────────────────
  // Simple endpoint for Docker / ALB health checks.
  app.get("/health", (_req: Request, res: Response) => {
    res.status(200).json({ status: "ok", service: "archline-backend" });
  });

  // ── Swagger UI ────────────────────────────────────────────────────────────
  // Serves the interactive API documentation at GET /api/docs
  //
  // Helmet's Content-Security-Policy is relaxed for this route only because
  // Swagger UI requires inline scripts and styles to render correctly.
  // This override does not affect any other route in the application.
  app.use(
    "/api/docs",
    (_req: Request, res: Response, next: NextFunction) => {
      res.setHeader(
        "Content-Security-Policy",
        [
          "default-src 'self'",
          "script-src 'self' 'unsafe-inline'",   // Swagger UI uses inline scripts
          "style-src 'self' 'unsafe-inline'",    // Swagger UI uses inline styles
          "img-src 'self' data: https:",          // Swagger logo served via data URI
          "font-src 'self' data:",
        ].join("; ")
      );
      next();
    },
    swaggerUi.serve,
    swaggerUi.setup(swaggerSpec, {
      customSiteTitle: "Archline API Docs — Xovo Systems",
      swaggerOptions: {
        // Pre-fills the Authorize dialog with the Bearer token scheme
        persistAuthorization: true,
      },
    })
  );

  // ── API routes ────────────────────────────────────────────────────────────
  app.use("/api", routes);

  // ── 404 handler ───────────────────────────────────────────────────────────
  // Catches any request that did not match a defined route.
  app.use((_req: Request, res: Response) => {
    res.status(404).json({
      success: false,
      error: {
        code: "NOT_FOUND",
        message: "The requested endpoint does not exist.",
      },
    });
  });

  // ── Global error handler ──────────────────────────────────────────────────
  // MUST be registered last — Express identifies error handlers by their
  // four-parameter signature (err, req, res, next).
  app.use(errorHandler);

  return app;
}
