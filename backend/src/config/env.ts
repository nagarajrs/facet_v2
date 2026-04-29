/**
 * src/config/env.ts
 *
 * Validates and exports all required environment variables.
 *
 * The application will throw at startup — before accepting any traffic —
 * if a required variable is missing. This prevents silent misconfiguration
 * in production deployments.
 */

/**
 * Reads an environment variable by name and throws if it is absent.
 *
 * @param key   - The environment variable name (e.g. "JWT_SECRET").
 * @param label - Human-readable description used in the error message.
 * @returns     The value of the environment variable.
 * @throws      Error if the variable is not set.
 */
function requireEnv(key: string, label: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(
      `[config/env] Missing required environment variable: ${key} (${label})`
    );
  }
  return value;
}

/**
 * Reads an optional environment variable, returning a default if absent.
 *
 * @param key          - The environment variable name.
 * @param defaultValue - Value to use when the variable is not set.
 * @returns            The env value or the provided default.
 */
function optionalEnv(key: string, defaultValue: string): string {
  return process.env[key] ?? defaultValue;
}

// ── Validated environment config ─────────────────────────────────────────────

/**
 * Centralised, typed environment configuration.
 * Import this object instead of accessing `process.env` directly anywhere else.
 */
export const env = {
  /** Current runtime environment. */
  NODE_ENV: optionalEnv("NODE_ENV", "development") as
    | "development"
    | "production"
    | "test",

  /** TCP port the Express server will listen on. */
  PORT: parseInt(optionalEnv("PORT", "3001"), 10),

  /** Full PostgreSQL connection string (used by Prisma). */
  DATABASE_URL: requireEnv("DATABASE_URL", "PostgreSQL connection string"),

  /** Secret key used to sign and verify JWTs. Must be long and random in production. */
  JWT_SECRET: requireEnv("JWT_SECRET", "JWT signing secret"),

  /** JWT expiry duration (e.g. "8h", "1d"). */
  JWT_EXPIRES_IN: optionalEnv("JWT_EXPIRES_IN", "8h"),

  /** Allowed CORS origin — the admin console URL. */
  FRONTEND_URL: optionalEnv("FRONTEND_URL", "http://localhost:3000"),

  /** Allowed CORS origin — the tenant portal URL. */
  TENANT_APP_URL: optionalEnv("TENANT_APP_URL", "http://localhost:3002"),

  // ── AWS S3 ────────────────────────────────────────────────────────────────
  // Single bucket for all binary storage: tenant logos and project documents.
  // Key layout:
  //   logos/                                    → tenant logo images
  //   tenant-{slug}/projects/{id}/              → project document files
  // Authentication via IAM role — no access keys in env vars.

  /** AWS region that hosts the S3 bucket (e.g. "us-east-1"). */
  AWS_REGION: requireEnv("AWS_REGION", "AWS region for S3"),

  /** Name of the S3 bucket used for tenant logos and project documents. */
  AWS_S3_BUCKET: requireEnv("AWS_S3_BUCKET", "S3 bucket name"),

  /**
   * AWS account ID — stored for reference and log context.
   * Not used directly in S3 API calls; the SDK resolves the bucket via name.
   */
  AWS_ACCOUNT_ID: optionalEnv("AWS_ACCOUNT_ID", ""),
} as const;
