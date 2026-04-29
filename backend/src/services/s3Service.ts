/**
 * src/services/s3Service.ts
 *
 * Thin wrapper around the AWS SDK S3 PutObject operation.
 * Handles uploading binary buffers (received from multer) to S3
 * and returns a publicly accessible URL for the stored object.
 *
 * Only tenant logo uploads are handled here. Extend this file if
 * additional S3 upload categories are added in the future.
 */

import { PutObjectCommand } from "@aws-sdk/client-s3";
import { randomUUID } from "crypto";
import { s3Client } from "../config/s3";
import { env } from "../config/env";

/**
 * Allowed image MIME types that may be uploaded as tenant logos.
 * The multer file filter enforces this list before the buffer reaches here,
 * but it is also exported so the filter can reference a single source of truth.
 */
export const ALLOWED_IMAGE_TYPES: readonly string[] = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/svg+xml",
];

/**
 * Maximum upload size in bytes (5 MB).
 * Enforced by multer before the buffer is held in memory.
 */
export const MAX_LOGO_BYTES = 5 * 1024 * 1024;

/**
 * Maps a MIME type to its canonical file extension.
 * Used to build the S3 object key so the stored file has the correct extension.
 *
 * @param mimeType - The MIME type string (e.g. "image/png").
 * @returns        A lowercase file extension without a leading dot (e.g. "png").
 */
function mimeToExtension(mimeType: string): string {
  const map: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png":  "png",
    "image/gif":  "gif",
    "image/webp": "webp",
    "image/svg+xml": "svg",
  };
  return map[mimeType] ?? "bin";
}

/**
 * Uploads an image buffer to S3 and returns its public URL.
 *
 * The object is stored under the `tenants/logos/` prefix with a UUID-based
 * key so that concurrent uploads never collide and the URL is unpredictable
 * (prevents enumeration of tenant logos).
 *
 * The bucket must have a bucket policy that grants `s3:GetObject` to `*`
 * (or use CloudFront with Origin Access Control) for the returned URL to be
 * publicly accessible. If the bucket is private, replace this with a
 * pre-signed URL strategy.
 *
 * @param buffer   - The raw image bytes from multer's memory storage.
 * @param mimeType - The validated MIME type of the uploaded file.
 * @returns        The publicly accessible HTTPS URL of the stored object.
 * @throws         Any AWS SDK error if the upload fails.
 */
export async function uploadLogoToS3(
  buffer: Buffer,
  mimeType: string
): Promise<string> {
  /** Unique S3 object key — UUID ensures no collisions between concurrent uploads. */
  const key = `tenants/logos/${randomUUID()}.${mimeToExtension(mimeType)}`;

  /** PutObject command that streams the buffer to the configured bucket. */
  const command = new PutObjectCommand({
    Bucket: env.AWS_S3_BUCKET,
    Key: key,
    Body: buffer,
    ContentType: mimeType,
  });

  await s3Client.send(command);

  /**
   * Standard S3 path-style URL.
   * Format: https://<bucket>.s3.<region>.amazonaws.com/<key>
   * This is stable even if the bucket region changes, because the region
   * is encoded in the URL rather than inferred from DNS.
   */
  return `https://${env.AWS_S3_BUCKET}.s3.${env.AWS_REGION}.amazonaws.com/${key}`;
}
