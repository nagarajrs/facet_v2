/**
 * src/config/database.ts
 *
 * Singleton Prisma Client instance for the entire application.
 *
 * A single PrismaClient is shared across the process to prevent exhausting
 * the PostgreSQL connection pool. In development, the instance is attached
 * to the global object so that hot-reloads (via ts-node-dev) do not create
 * a new client on every file change.
 */

import { PrismaClient } from "@prisma/client";
import { env } from "./env";

/** Extend the Node.js global type to hold our Prisma singleton in dev. */
declare global {
  // eslint-disable-next-line no-var
  var __prisma: PrismaClient | undefined;
}

/**
 * Creates a new PrismaClient configured for the current environment.
 * Query logging is enabled in development to aid debugging.
 */
function createPrismaClient(): PrismaClient {
  return new PrismaClient({
    log:
      env.NODE_ENV === "development"
        ? ["query", "info", "warn", "error"]
        : ["warn", "error"],
  });
}

/**
 * The application-wide Prisma Client instance.
 *
 * - In production: a fresh instance is created once per process start.
 * - In development: the instance is cached on `global` to survive hot-reloads.
 */
export const prisma: PrismaClient =
  env.NODE_ENV === "production"
    ? createPrismaClient()
    : (global.__prisma ??= createPrismaClient());
