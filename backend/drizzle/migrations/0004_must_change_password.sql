-- tenant_users.must_change_password was added to schema.ts for the client-invite
-- flow but never got a real migration — it was instead patched in as an ad hoc
-- ALTER inside tenantProvisioningService.ts, which runs AFTER a new tenant's
-- admin-user INSERT, so every tenant creation failed with "column does not exist".

ALTER TABLE "tenant_users" ADD COLUMN "must_change_password" boolean DEFAULT false NOT NULL;
