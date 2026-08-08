-- Tenant-scoped roles: allow tenants to eventually create their own custom
-- roles without colliding with other tenants' role names or leaking into
-- other tenants' dropdowns. Purely additive/non-destructive to existing rows
-- — every existing role keeps tenant_id = NULL, so nothing changes in
-- practice until a tenant actually creates a custom role.
ALTER TABLE "roles" ADD COLUMN "tenant_id" text;
--> statement-breakpoint
ALTER TABLE "roles" ADD CONSTRAINT "roles_tenant_id_tenants_id_fk"
  FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint

-- Drop the old global-uniqueness constraint on name...
ALTER TABLE "roles" DROP CONSTRAINT "roles_name_unique";
--> statement-breakpoint

-- ...and replace it with two partial unique indexes. A plain composite
-- UNIQUE(tenant_id, name) can't express this correctly: Postgres treats
-- NULL <> NULL, so two different system roles both named e.g. "Project
-- Manager" (both tenant_id = NULL) would NOT collide under a naive composite
-- unique. The partial-index pair below is the actual fix.
CREATE UNIQUE INDEX "roles_system_name_unique" ON "roles" ("name") WHERE "tenant_id" IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX "roles_tenant_name_unique" ON "roles" ("tenant_id", "name") WHERE "tenant_id" IS NOT NULL;
