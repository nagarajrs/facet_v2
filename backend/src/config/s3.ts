/**
 * src/config/s3.ts
 *
 * Singleton AWS S3 client for the Archline backend.
 *
 * Authentication strategy: default AWS credential provider chain.
 * When running on ECS or EC2 the SDK automatically reads credentials from the
 * IAM role attached to the task / instance — no access keys are needed or
 * stored anywhere in the codebase or environment.
 *
 * Credential resolution order (handled transparently by the SDK):
 *   1. Environment variables (AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY) — not used in prod
 *   2. ECS task role                   ← used in production
 *   3. EC2 instance profile            ← fallback if not on ECS
 *   4. ~/.aws/credentials              ← local developer machines only
 */

import { S3Client } from "@aws-sdk/client-s3";
import { env } from "./env";

const explicitCredentials =
  env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY
    ? { accessKeyId: env.AWS_ACCESS_KEY_ID, secretAccessKey: env.AWS_SECRET_ACCESS_KEY }
    : undefined;

if (explicitCredentials) {
  console.log("🔑 S3: using explicit AWS credentials from environment (local dev)");
} else {
  console.log("🔑 S3: using IAM role credential chain (production)");
}

/**
 * Shared S3Client instance for all S3 operations (logos + project documents).
 * When AWS_ACCESS_KEY_ID + AWS_SECRET_ACCESS_KEY are set in the environment
 * those are used directly (local dev). Otherwise the SDK falls through to the
 * IAM role attached to the ECS task / EC2 instance (production).
 */
export const s3Client = new S3Client({
  region: env.AWS_REGION,
  ...(explicitCredentials && { credentials: explicitCredentials }),
});
