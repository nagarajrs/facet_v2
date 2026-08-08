/**
 * src/config/ses.ts
 *
 * AWS SES client singleton for sending transactional emails.
 * Uses the same IAM role credential chain as the S3 client.
 */

import { SESClient } from "@aws-sdk/client-ses";
import { SNSClient } from "@aws-sdk/client-sns";
import { env } from "./env";

const explicitCredentials =
  env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY
    ? { accessKeyId: env.AWS_ACCESS_KEY_ID, secretAccessKey: env.AWS_SECRET_ACCESS_KEY }
    : undefined;

export const sesClient = new SESClient({
  region: env.AWS_REGION,
  ...(explicitCredentials && { credentials: explicitCredentials }),
});

export const snsClient = new SNSClient({
  region: env.AWS_REGION,
  ...(explicitCredentials && { credentials: explicitCredentials }),
});
