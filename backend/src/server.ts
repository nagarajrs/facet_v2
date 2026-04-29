/**
 * src/server.ts
 *
 * Entry point for the Facet backend server.
 *
 * Responsibilities:
 *   - Load and validate environment variables (via config/env.ts).
 *   - Create the Express application.
 *   - Start listening on the configured port.
 *   - Handle graceful shutdown on SIGTERM / SIGINT (important for containers).
 */

import { env } from "./config/env";
import { createApp } from "./app";
import { prisma } from "./config/database";

/** The configured Express application instance. */
const app = createApp();

/**
 * The HTTP server handle — kept in scope so gracefulShutdown can close it.
 * Using `http.Server` type is not strictly needed here since Express returns it.
 */
const server = app.listen(env.PORT, () => {
  console.log(`✅ Facet backend running on port ${env.PORT} (${env.NODE_ENV})`);
});

/**
 * Gracefully shuts down the server.
 *
 * Stops accepting new connections, waits for in-flight requests to complete,
 * then disconnects Prisma from the database. This gives containers a clean
 * exit on SIGTERM (sent by Docker / Kubernetes during deploys or scale-downs).
 *
 * @param signal - The OS signal that triggered the shutdown (for logging).
 */
async function gracefulShutdown(signal: string): Promise<void> {
  console.log(`\n⚠️  Received ${signal}. Shutting down gracefully...`);

  // Stop accepting new connections
  server.close(async () => {
    console.log("🔌 HTTP server closed.");

    // Disconnect Prisma to release the database connection pool
    await prisma.$disconnect();
    console.log("🗄️  Database connection closed.");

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
