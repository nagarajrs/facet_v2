/**
 * src/config/database.ts
 *
 * Drizzle ORM client — the single database connection used across the entire app.
 *
 * Uses a pg Pool for connection pooling. All services import `db` from here.
 * The Pool is a module-level singleton — Node.js module caching ensures it is
 * created once per process, surviving ts-node-dev hot-reloads without leaking
 * connections.
 *
 * Pool sizing:
 *   - Production: up to 20 connections (sized for AWS RDS General Purpose tier).
 *   - Development: capped at 5 to avoid exhausting the local Docker postgres.
 */

import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "./env";
import * as schema from "../db/schema";

/**
 * pg connection pool.
 * Drizzle acquires and releases connections automatically per query.
 */
const pool = new Pool({
  connectionString: env.DATABASE_URL,
  max: env.NODE_ENV === "production" ? 20 : 5,
});

/**
 * Drizzle ORM client bound to the pg pool and the full platform schema.
 *
 * The schema binding enables the relational query API:
 *   db.query.tenants.findMany({ with: { plan: true } })
 *
 * Query logging is enabled in development to aid debugging.
 */
export const db = drizzle(pool, {
  schema,
  logger: env.NODE_ENV === "development",
});

/**
 * Gracefully drains and closes all connections in the pg pool.
 * Called during SIGTERM / SIGINT shutdown in server.ts.
 */
export async function closePool(): Promise<void> {
  await pool.end();
}
