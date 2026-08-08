-- Free-mail-domain login disambiguation: tenants.domain can no longer be
-- globally unique-and-required, since firms sharing a free-mail provider
-- (Gmail, Outlook.com, etc.) can't be disambiguated by domain alone. Those
-- tenants get domain = NULL (Postgres unique indexes allow multiple NULLs,
-- so no data migration is needed for existing tenants — every current row
-- already has a real, unique domain and is unaffected) and are resolved by
-- slug (workspace ID) instead.
ALTER TABLE "tenants" ALTER COLUMN "domain" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "is_free_mail_domain" boolean DEFAULT false NOT NULL;
