/**
 * src/server.ts
 *
 * Entry point for the Archline backend server.
 *
 * Responsibilities:
 *   - Load and validate environment variables (via config/env.ts).
 *   - Create the Express application.
 *   - Start listening on the configured port.
 *   - Handle graceful shutdown on SIGTERM / SIGINT (important for containers).
 */

import { env } from "./config/env";
import { createApp } from "./app";
import { closePool } from "./config/database";
import { PutBucketCorsCommand } from "@aws-sdk/client-s3";
import { s3Client } from "./config/s3";

/**
 * Configures CORS on the S3 bucket so browsers can PUT presigned upload URLs.
 * Without this, browser cross-origin PUT requests are blocked before reaching S3.
 * AllowedOrigins ["*"] is safe here — the presigned URL itself is the security layer.
 */
async function configureBucketCors(): Promise<void> {
  try {
    await s3Client.send(
      new PutBucketCorsCommand({
        Bucket: env.AWS_S3_BUCKET,
        CORSConfiguration: {
          CORSRules: [
            {
              AllowedHeaders: ["*"],
              AllowedMethods: ["PUT", "GET"],
              AllowedOrigins: ["*"],
              ExposeHeaders: ["ETag"],
              MaxAgeSeconds: 3600,
            },
          ],
        },
      })
    );
    console.log(`✅ S3 CORS configured on ${env.AWS_S3_BUCKET}`);
  } catch (err) {
    console.error("⚠️  Failed to set S3 CORS — presigned uploads may fail from browsers:", err);
  }
}

/** The configured Express application instance. */
const app = createApp();

/**
 * The HTTP server handle — kept in scope so gracefulShutdown can close it.
 */
const server = app.listen(env.PORT, () => {
  console.log(`✅ Archline backend running on port ${env.PORT} (${env.NODE_ENV})`);
  configureBucketCors();
});

/**
 * Gracefully shuts down the server.
 *
 * Stops accepting new connections, waits for in-flight requests to complete,
 * then drains the pg connection pool. This gives containers a clean exit on
 * SIGTERM (sent by Docker / Kubernetes during deploys or scale-downs).
 *
 * @param signal - The OS signal that triggered the shutdown (for logging).
 */
async function gracefulShutdown(signal: string): Promise<void> {
  console.log(`\n⚠️  Received ${signal}. Shutting down gracefully...`);

  server.close(async () => {
    console.log("🔌 HTTP server closed.");

    // Drain all pg connections back to the pool and close it
    await closePool();
    console.log("🗄️  Database connection pool closed.");

    process.exit(0);
  });

  // Force-exit after 10 seconds if graceful shutdown stalls
  setTimeout(() => {
    console.error("❌ Graceful shutdown timed out. Forcing exit.");
    process.exit(1);
  }, 10_000);
}

// ── Signal handlers ───────────────────────────────────────────────────────────
// SIGTERM: sent by Docker / Kubernetes when stopping a container
process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));

// SIGINT: sent when the user presses Ctrl+C during local development
process.on("SIGINT", () => gracefulShutdown("SIGINT"));

// Log unhandled promise rejections to prevent silent failures
process.on("unhandledRejection", (reason) => {
  console.error("❌ Unhandled Promise Rejection:", reason);
});
