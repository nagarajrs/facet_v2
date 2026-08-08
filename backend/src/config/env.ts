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

  /**
   * Explicit AWS credentials — for local development only.
   * In production (ECS/EC2) leave these unset; the SDK will automatically
   * use the attached IAM role via the instance/task metadata service.
   */
  AWS_ACCESS_KEY_ID: optionalEnv("AWS_ACCESS_KEY_ID", ""),
  AWS_SECRET_ACCESS_KEY: optionalEnv("AWS_SECRET_ACCESS_KEY", ""),

  // ── AWS SES (email) ───────────────────────────────────────────────────────
  /** Verified sender address in AWS SES. Must be domain-verified. */
  SES_FROM_EMAIL: optionalEnv("SES_FROM_EMAIL", "noreply@archline.dev"),

  // ── AWS SNS (SMS) ─────────────────────────────────────────────────────────
  // SMS is sent via AWS SNS Transactional. Credentials come from the same
  // IAM role used for S3; no additional keys are required.
  /** Sender ID shown on SMS messages (max 11 alphanumeric chars). */
  SNS_SENDER_ID: optionalEnv("SNS_SENDER_ID", "Archline"),

  /** Distribution address for internal Xovo Systems tenant-deletion alerts. */
  INTERNAL_ALERTS_EMAIL: optionalEnv("INTERNAL_ALERTS_EMAIL", "internal-alerts@archline.dev"),
} as const;
