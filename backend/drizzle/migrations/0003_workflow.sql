-- Public-schema changes for the document workflow feature.
-- Tenant-schema changes (versioning, approval tables) are handled
-- by tenantProvisioningService.ts (idempotent per-tenant DDL).

CREATE TABLE "document_tags" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "document_tags_name_unique" UNIQUE("name")
);
--> statement-breakpoint
ALTER TABLE "template_folders" ADD COLUMN "tags" jsonb DEFAULT '[]'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "template_folders" ADD COLUMN "document_type" text;
