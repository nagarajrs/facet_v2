/**
 * drizzle.config.ts
 *
 * Configuration for drizzle-kit — the CLI tool for schema diffing and migrations.
 *
 * Commands (run from the backend/ directory):
 *   npm run db:generate  — diff schema.ts against the last migration state,
 *                          emit a new SQL file in drizzle/migrations/
 *   npm run db:migrate   — apply all pending SQL migration files to the database
 *   npm run db:studio    — open Drizzle Studio (visual database browser)
 *
 * Migration files in drizzle/migrations/ MUST be committed to version control.
 * On docker compose up and on production deployment, db:migrate applies any
 * pending migrations before the server starts.
 *
 * DATABASE_URL is read from the environment — never hardcode credentials here.
 */

import { defineConfig } from "drizzle-kit";

export default defineConfig({
  /** Source of truth for the schema — all table and relation definitions. */
  schema: "./src/db/schema.ts",

  /** Output directory for generated SQL migration files. */
  out: "./drizzle/migrations",

  /** Target database dialect. */
  dialect: "postgresql",

  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
});
