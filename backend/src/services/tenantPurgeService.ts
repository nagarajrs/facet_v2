/**
 * src/services/tenantPurgeService.ts
 *
 * S3 cleanup for a permanently-purged tenant. Counterpart to
 * tenantProvisioningService.ts's schema provisioning — this tears down the
 * S3 side of a tenant's data.
 *
 * Note the S3 key prefix uses a hyphen (tenant-{slug}/...), unlike the
 * Postgres schema name which uses an underscore (tenant_{slug}) — do not
 * conflate the two when constructing the prefix here.
 */

import { ListObjectsV2Command, DeleteObjectsCommand } from "@aws-sdk/client-s3";
import { s3Client } from "../config/s3";
import { env } from "../config/env";

/**
 * Deletes every S3 object under tenant-{slug}/ for the given tenant.
 * Paginated list + batched delete (S3 allows up to 1000 keys per delete call).
 * Idempotent — re-running against an already-empty prefix is a no-op, so this
 * is safe to call again if a purge attempt previously failed partway through.
 */
export async function purgeTenantS3Objects(slug: string): Promise<void> {
  const prefix = `tenant-${slug}/`;
  let continuationToken: string | undefined;

  do {
    const listed = await s3Client.send(
      new ListObjectsV2Command({
        Bucket: env.AWS_S3_BUCKET,
        Prefix: prefix,
        ContinuationToken: continuationToken,
      })
    );

    const keys = (listed.Contents ?? [])
      .map((obj) => obj.Key)
      .filter((key): key is string => !!key)
      .map((Key) => ({ Key }));

    if (keys.length > 0) {
      await s3Client.send(
        new DeleteObjectsCommand({
          Bucket: env.AWS_S3_BUCKET,
          Delete: { Objects: keys, Quiet: true },
        })
      );
    }

    continuationToken = listed.IsTruncated ? listed.NextContinuationToken : undefined;
  } while (continuationToken);
}
