-- Tenant deletion lifecycle: ACTIVE/TRIAL <-> SUSPENDED -> PENDING_DELETION -> DELETED.
-- INACTIVE is deprecated in favor of SUSPENDED (both already blocked login
-- identically) — kept in the enum since native PG enums can't cheaply drop
-- values, but existing INACTIVE rows are migrated below.
ALTER TYPE "tenant_status" ADD VALUE 'PENDING_DELETION';
--> statement-breakpoint
ALTER TYPE "tenant_status" ADD VALUE 'DELETED';
--> statement-breakpoint

ALTER TABLE "tenants" ADD COLUMN "pending_deletion_at" timestamp;
--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "scheduled_purge_at" timestamp;
--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "deletion_notices_sent" jsonb DEFAULT '[]'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "ready_to_purge" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "ready_to_purge_at" timestamp;
--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "deleted_at" timestamp;
--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "deletion_reason" text;
--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "deletion_requested_by_admin_id" text;
--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "purge_confirmed_by_admin_id" text;
--> statement-breakpoint
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_deletion_requested_by_admin_id_admins_id_fk"
  FOREIGN KEY ("deletion_requested_by_admin_id") REFERENCES "public"."admins"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_purge_confirmed_by_admin_id_admins_id_fk"
  FOREIGN KEY ("purge_confirmed_by_admin_id") REFERENCES "public"."admins"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint

-- Data migration: fold the deprecated INACTIVE status into SUSPENDED.
-- Safe whether 0 or N rows currently have INACTIVE.
UPDATE "tenants" SET "status" = 'SUSPENDED' WHERE "status" = 'INACTIVE';
