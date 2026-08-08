/**
 * src/scripts/runDeletionSweep.ts
 *
 * One-off entrypoint for the daily tenant-deletion sweep. Invoked as a
 * scheduled ECS Fargate task (see terraform/scheduler.tf) with the backend
 * image's container command overridden to run this compiled script directly
 * instead of starting the HTTP server — the same override-command mechanism
 * already used for one-off provisioning tasks.
 *
 * Never purges anything itself — only sends grace-period warning notices and
 * flags tenants "ready to purge" once their 30 days have elapsed.
 */

import { runDeletionSweep } from "../services/tenantService";

runDeletionSweep()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("[sweep] fatal error", err);
    process.exit(1);
  });
