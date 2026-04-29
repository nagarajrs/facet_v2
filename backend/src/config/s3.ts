/**
 * src/config/s3.ts
 *
 * Singleton AWS S3 client for the Facet backend.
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

/**
 * Shared S3Client instance configured for the region that holds the
 * tenant logo bucket. Import this wherever S3 operations are needed
 * rather than constructing a new client each time.
 */
export const s3Client = new S3Client({
  /**
   * AWS region where the S3 bucket lives.
   * Must match the bucket's actual region — cross-region requests succeed
   * but add unnecessary latency and can incur transfer costs.
   */
  region: env.AWS_REGION,

  // No `credentials` property — the SDK's DefaultCredentialsProvider resolves
  // them from the execution environment (IAM role, instance profile, etc.).
});
