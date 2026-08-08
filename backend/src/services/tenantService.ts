/**
 * src/services/tenantService.ts
 *
 * Business logic for tenant (architectural firm) management.
 *
 * All tenant CRUD operations live here. Controllers never query the database
 * directly — they delegate entirely to this service layer.
 */

import { eq, ne, or, ilike, and, count, desc, sql } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { db } from "../config/database";
import { tenants, tenantUsers, templates, pricingPlans, TenantStatus } from "../db/schema";
import { AppError } from "../middleware/errorHandler";
import { CreateTenantDto, UpdateTenantDto } from "../types";
import { provisionTenantSchema } from "./tenantProvisioningService";
import { purgeTenantS3Objects } from "./tenantPurgeService";
import * as notify from "./notificationService";
import { isFreeMailDomain } from "../config/freeMailDomains";

/** bcrypt rounds for hashing tenant admin passwords at onboarding. */
const SALT_ROUNDS = 10;

/**
 * Enforced tenant lifecycle state machine (see schema.ts's tenantStatusEnum
 * doc comment for the full picture). PENDING_DELETION → DELETED is
 * deliberately absent here — that transition only happens inside
 * purgeTenant(), gated by its own preconditions, never via updateTenantStatus.
 */
const ALLOWED_TRANSITIONS: Record<TenantStatus, TenantStatus[]> = {
  ACTIVE: ["SUSPENDED"],
  TRIAL: ["ACTIVE", "SUSPENDED"],
  SUSPENDED: ["ACTIVE", "PENDING_DELETION"],
  PENDING_DELETION: ["SUSPENDED"],
  DELETED: [],
  INACTIVE: ["ACTIVE", "SUSPENDED"], // deprecated — drain path only
};

const GRACE_PERIOD_DAYS = 30;
const NOTICE_DAYS = [1, 15, 25] as const;

/**
 * Converts a firm name into a URL-safe slug.
 * Example: "Acme Architects & Partners" → "acme-architects-partners"
 *
 * @param name - Raw firm name to slugify.
 * @returns    Lowercase, hyphenated, alphanumeric slug.
 */
function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "") // remove non-alphanumeric chars
    .replace(/\s+/g, "-")          // spaces → hyphens
    .replace(/-+/g, "-");          // collapse consecutive hyphens
}

/**
 * Ensures a slug is unique in the database.
 * If the base slug is taken, appends a numeric suffix (e.g. "-2", "-3").
 *
 * @param baseSlug  - Initial slug derived from the firm name.
 * @param excludeId - Tenant ID to exclude (used during updates so the tenant doesn't conflict with itself).
 * @returns         A slug not present in any other tenant record.
 */
async function uniqueSlug(
  baseSlug: string,
  excludeId?: string
): Promise<string> {
  let candidate = baseSlug;
  let counter = 1;

  while (true) {
    const [existing] = await db
      .select({ id: tenants.id })
      .from(tenants)
      .where(eq(tenants.slug, candidate))
      .limit(1);

    // Slug is free, or it belongs to the tenant being updated
    if (!existing || existing.id === excludeId) {
      return candidate;
    }

    counter += 1;
    candidate = `${baseSlug}-${counter}`;
  }
}

/** Pricing plan columns included in tenant API responses. */
const PLAN_COLUMNS = {
  id: true,
  name: true,
  price: true,
  currency: true,
} as const;

// ── Read operations ──────────────────────────────────────────────────────────

/**
 * Retrieves a paginated, optionally filtered list of tenants.
 *
 * @param page   - 1-indexed page number.
 * @param limit  - Records per page (capped at 100).
 * @param search - Optional string matched case-insensitively against name, email, slug.
 * @returns      Array of tenant records (with plan) and total record count.
 */
export async function listTenants(
  page: number = 1,
  limit: number = 20,
  search?: string
): Promise<{ tenants: unknown[]; total: number }> {
  const safeLimit = Math.min(limit, 100);
  const offset = (page - 1) * safeLimit;

  /**
   * Build a reusable WHERE clause so the same condition drives both the data
   * query and the COUNT query that runs in parallel.
   */
  const whereClause = search
    ? or(
        ilike(tenants.name, `%${search}%`),
        ilike(tenants.email, `%${search}%`),
        ilike(tenants.slug, `%${search}%`)
      )
    : undefined;

  // Run data and count queries in parallel — one DB round-trip
  const [rows, countResult] = await Promise.all([
    db.query.tenants.findMany({
      where: whereClause,
      limit: safeLimit,
      offset,
      orderBy: [desc(tenants.createdAt)],
      with: { plan: { columns: PLAN_COLUMNS } },
    }),
    db.select({ total: count() }).from(tenants).where(whereClause),
  ]);

  return { tenants: rows, total: Number(countResult[0].total) };
}

/**
 * Retrieves a single tenant by its primary key, including its pricing plan.
 *
 * @param id - Tenant primary key.
 * @returns  Tenant record with plan.
 * @throws   AppError 404 if the tenant does not exist.
 */
export async function getTenantById(id: string): Promise<unknown> {
  const tenant = await db.query.tenants.findFirst({
    where: (t, { eq }) => eq(t.id, id),
    with: { plan: { columns: PLAN_COLUMNS } },
  });

  if (!tenant) {
    throw new AppError(
      404,
      "TENANT_NOT_FOUND",
      `Tenant with ID "${id}" not found.`
    );
  }

  return tenant;
}

/**
 * Returns the admin user (isAdmin = true) for a given tenant.
 * Used by the Edit Tenant modal to pre-fill the admin credentials section.
 *
 * @param tenantId - The tenant's primary key.
 * @returns        { id, name, email } of the admin user.
 * @throws         AppError 404 if the tenant has no admin user.
 */
export async function getTenantAdmin(
  tenantId: string
): Promise<{ id: string; name: string; email: string }> {
  const [admin] = await db
    .select({ id: tenantUsers.id, name: tenantUsers.name, email: tenantUsers.email })
    .from(tenantUsers)
    .where(and(eq(tenantUsers.tenantId, tenantId), eq(tenantUsers.isAdmin, true)))
    .limit(1);

  if (!admin) {
    throw new AppError(404, "ADMIN_NOT_FOUND", "No admin user found for this tenant.");
  }

  return admin;
}

// ── Write operations ─────────────────────────────────────────────────────────

/**
 * Creates a new tenant and its initial admin user in a single database transaction.
 *
 * Atomicity guarantee: either both records are created or neither is —
 * no orphaned tenants without an admin user.
 *
 * @param dto - Validated creation data including the adminUser sub-object.
 * @returns   Newly created tenant record with its plan.
 * @throws    AppError 400 if the planId does not exist or is inactive.
 * @throws    AppError 409 if the tenant email is already in use.
 */
export async function createTenant(dto: CreateTenantDto): Promise<unknown> {
  // Verify the pricing plan before the transaction to keep the lock window short
  if (dto.planId) {
    const [plan] = await db
      .select({ id: pricingPlans.id, isActive: pricingPlans.isActive })
      .from(pricingPlans)
      .where(eq(pricingPlans.id, dto.planId))
      .limit(1);

    if (!plan) {
      throw new AppError(
        400,
        "PLAN_NOT_FOUND",
        `Pricing plan "${dto.planId}" does not exist.`
      );
    }
    if (!plan.isActive) {
      throw new AppError(
        400,
        "PLAN_INACTIVE",
        "Cannot assign an inactive pricing plan."
      );
    }
  }

  // Check tenant email uniqueness before starting the transaction
  const [emailConflict] = await db
    .select({ id: tenants.id })
    .from(tenants)
    .where(eq(tenants.email, dto.email.toLowerCase().trim()))
    .limit(1);

  if (emailConflict) {
    throw new AppError(
      409,
      "EMAIL_IN_USE",
      `A tenant with email "${dto.email}" already exists.`
    );
  }

  // A shared free-mail provider (gmail.com, outlook.com, etc.) can't
  // uniquely identify one firm, so those tenants get domain = NULL and are
  // resolved by slug (workspace ID) at login instead — skip the uniqueness
  // check entirely since any number of free-mail tenants may coexist.
  const trimmedDomain = dto.domain.trim().toLowerCase();
  const isFreeMail = isFreeMailDomain(trimmedDomain);
  const tenantDomain = isFreeMail ? null : trimmedDomain;

  if (!isFreeMail) {
    // Check domain uniqueness — domain is used to identify the tenant at login
    const [domainConflict] = await db
      .select({ id: tenants.id })
      .from(tenants)
      .where(eq(tenants.domain, trimmedDomain))
      .limit(1);

    if (domainConflict) {
      throw new AppError(
        409,
        "DOMAIN_IN_USE",
        `A tenant with domain "${dto.domain}" already exists.`
      );
    }
  }

  // Generate a unique slug (may need multiple DB reads for collision resolution)
  const baseSlug = dto.slug ? slugify(dto.slug) : slugify(dto.name);
  const slug = await uniqueSlug(baseSlug);

  /**
   * Hash the admin password before the transaction.
   * Running bcrypt inside the transaction would hold a DB connection open
   * during the hashing delay, wasting pool resources.
   */
  const hashedAdminPassword = await bcrypt.hash(
    dto.adminUser.password,
    SALT_ROUNDS
  );

  /**
   * Atomic transaction: tenant + admin user created together.
   * A failure in either insert rolls back both.
   */
  const tenantId = await db.transaction(async (tx) => {
    // Insert tenant first — need its ID for the user record
    const [inserted] = await tx
      .insert(tenants)
      .values({
        name: dto.name.trim(),
        slug,
        email: dto.email.toLowerCase().trim(),
        domain: tenantDomain,
        isFreeMailDomain: isFreeMail,
        phone: dto.phone?.trim() ?? null,
        address: dto.address?.trim() ?? null,
        planId: dto.planId ?? null,
        status: "TRIAL" as TenantStatus,
        logo: dto.logo ?? null,
        colorCode: dto.colorCode ?? null,
      })
      .returning({ id: tenants.id });

    // Create the initial admin user linked to the new tenant
    await tx.insert(tenantUsers).values({
      tenantId: inserted.id,
      name: dto.adminUser.name.trim(),
      email: dto.adminUser.email.toLowerCase().trim(),
      password: hashedAdminPassword,
      isAdmin: true,
      isActive: true,
    });

    return inserted.id;
  });

  // Provision the per-tenant PostgreSQL schema (CREATE SCHEMA + tables).
  // If provisioning fails, remove the tenant record so the admin can retry
  // without leaving an orphaned tenant with no workspace.
  try {
    await provisionTenantSchema(slug);
  } catch (error) {
    await db.delete(tenants).where(eq(tenants.id, tenantId));
    throw new AppError(
      500,
      "SCHEMA_PROVISION_FAILED",
      "Tenant was created but workspace provisioning failed. Please try again."
    );
  }

  // Fetch with plan relation for the API response
  return db.query.tenants.findFirst({
    where: (t, { eq }) => eq(t.id, tenantId),
    with: { plan: { columns: PLAN_COLUMNS } },
  });
}

/**
 * Updates an existing tenant's mutable fields.
 * Only fields present in the DTO are modified (partial update semantics).
 *
 * @param id  - Tenant primary key.
 * @param dto - Partial update payload.
 * @returns   Updated tenant record with plan.
 * @throws    AppError 404 if the tenant does not exist.
 * @throws    AppError 409 if the new email is already used by another tenant.
 */
export async function updateTenant(
  id: string,
  dto: UpdateTenantDto
): Promise<unknown> {
  await getTenantById(id); // throws 404 if missing

  if (dto.email) {
    const [conflict] = await db
      .select({ id: tenants.id })
      .from(tenants)
      .where(
        and(
          eq(tenants.email, dto.email.toLowerCase().trim()),
          ne(tenants.id, id)
        )
      )
      .limit(1);

    if (conflict) {
      throw new AppError(
        409,
        "EMAIL_IN_USE",
        `Email "${dto.email}" is already in use.`
      );
    }
  }

  // Same free-mail branch as createTenant: a shared provider skips the
  // uniqueness check and gets persisted as domain = NULL instead.
  let domainUpdate: { domain: string | null; isFreeMailDomain: boolean } | undefined;
  if (dto.domain) {
    const trimmedDomain = dto.domain.trim().toLowerCase();
    const isFreeMail = isFreeMailDomain(trimmedDomain);

    if (!isFreeMail) {
      const [conflict] = await db
        .select({ id: tenants.id })
        .from(tenants)
        .where(
          and(
            eq(tenants.domain, trimmedDomain),
            ne(tenants.id, id)
          )
        )
        .limit(1);

      if (conflict) {
        throw new AppError(
          409,
          "DOMAIN_IN_USE",
          `Domain "${dto.domain}" is already registered to another tenant.`
        );
      }
    }

    domainUpdate = { domain: isFreeMail ? null : trimmedDomain, isFreeMailDomain: isFreeMail };
  }

  await db
    .update(tenants)
    .set({
      ...(dto.name && { name: dto.name.trim() }),
      ...(dto.email && { email: dto.email.toLowerCase().trim() }),
      ...(dto.phone !== undefined && { phone: dto.phone?.trim() ?? null }),
      ...(dto.address !== undefined && { address: dto.address?.trim() ?? null }),
      ...(dto.planId !== undefined && { planId: dto.planId }),
      ...(dto.logo !== undefined && { logo: dto.logo ?? null }),
      ...(domainUpdate && domainUpdate),
      ...(dto.colorCode !== undefined && { colorCode: dto.colorCode ?? null }),
    })
    .where(eq(tenants.id, id));

  // ── Admin user update (optional) ───────────────────────────────────────────
  if (dto.adminUser && Object.keys(dto.adminUser).some(Boolean)) {
    const [adminUser] = await db
      .select({ id: tenantUsers.id, email: tenantUsers.email })
      .from(tenantUsers)
      .where(and(eq(tenantUsers.tenantId, id), eq(tenantUsers.isAdmin, true)))
      .limit(1);

    if (adminUser) {
      const newEmail = dto.adminUser.email?.toLowerCase().trim();

      // Guard against email collision within the same tenant
      if (newEmail && newEmail !== adminUser.email) {
        const [conflict] = await db
          .select({ id: tenantUsers.id })
          .from(tenantUsers)
          .where(
            and(
              eq(tenantUsers.tenantId, id),
              eq(tenantUsers.email, newEmail),
              ne(tenantUsers.id, adminUser.id)
            )
          )
          .limit(1);

        if (conflict) {
          throw new AppError(
            409,
            "ADMIN_EMAIL_IN_USE",
            `Email "${newEmail}" is already used by another user in this tenant.`
          );
        }
      }

      const adminPatch: Record<string, unknown> = {};
      if (dto.adminUser.name?.trim()) adminPatch.name = dto.adminUser.name.trim();
      if (newEmail) adminPatch.email = newEmail;
      if (dto.adminUser.password) {
        adminPatch.password = await bcrypt.hash(dto.adminUser.password, SALT_ROUNDS);
      }

      if (Object.keys(adminPatch).length > 0) {
        await db
          .update(tenantUsers)
          .set(adminPatch)
          .where(eq(tenantUsers.id, adminUser.id));
      }
    }
  }

  return db.query.tenants.findFirst({
    where: (t, { eq }) => eq(t.id, id),
    with: { plan: { columns: PLAN_COLUMNS } },
  });
}

/**
 * Changes the lifecycle status of a tenant (e.g. ACTIVE → SUSPENDED).
 * Validated against ALLOWED_TRANSITIONS — this is defense-in-depth on top of
 * the route-level VALID_STATUSES allow-list, which already restricts the
 * generic status PATCH to ACTIVE/SUSPENDED/TRIAL so PENDING_DELETION/DELETED
 * can never be reached this way.
 *
 * @param id     - Tenant primary key.
 * @param status - New TenantStatus value.
 * @returns      Updated tenant record with plan.
 * @throws       AppError 404 if the tenant does not exist.
 * @throws       AppError 409 if the transition isn't allowed from the current status.
 */
export async function updateTenantStatus(
  id: string,
  status: TenantStatus
): Promise<unknown> {
  const tenant = await getTenantRawById(id);

  if (!ALLOWED_TRANSITIONS[tenant.status].includes(status)) {
    throw new AppError(
      409,
      "INVALID_TRANSITION",
      `Cannot change status from ${tenant.status} to ${status}.`
    );
  }

  await db.update(tenants).set({ status }).where(eq(tenants.id, id));

  return db.query.tenants.findFirst({
    where: (t, { eq }) => eq(t.id, id),
    with: { plan: { columns: PLAN_COLUMNS } },
  });
}

/**
 * Minimal raw tenant row fetch (no plan join) for internal lifecycle checks
 * that only need status/slug/name, not the full API-response shape.
 */
async function getTenantRawById(id: string) {
  const [tenant] = await db.select().from(tenants).where(eq(tenants.id, id)).limit(1);
  if (!tenant) {
    throw new AppError(404, "TENANT_NOT_FOUND", `Tenant with ID "${id}" not found.`);
  }
  return tenant;
}

/** Every admin user (isAdmin = true) for a tenant — used to fan out lifecycle notices. */
export async function getTenantAdmins(
  tenantId: string
): Promise<{ name: string; email: string }[]> {
  return db
    .select({ name: tenantUsers.name, email: tenantUsers.email })
    .from(tenantUsers)
    .where(and(eq(tenantUsers.tenantId, tenantId), eq(tenantUsers.isAdmin, true)));
}

/**
 * SUSPENDED → PENDING_DELETION. Requires the operator to type the tenant's
 * exact slug (GitHub-repo-delete-style friction) and starts the 30-day
 * grace period. Sends the initial "scheduled" notice best-effort — a failure
 * here isn't fatal, since the sweep's own day-1 notice check will retry it.
 *
 * @throws AppError 409 if the tenant isn't currently SUSPENDED.
 * @throws AppError 400 if the typed slug doesn't match.
 */
export async function enterPendingDeletion(
  id: string,
  confirmedSlug: string,
  actorAdminId: string
): Promise<unknown> {
  const tenant = await getTenantRawById(id);

  if (tenant.status !== "SUSPENDED") {
    throw new AppError(409, "INVALID_STATE", "Tenant must be SUSPENDED before it can be scheduled for deletion.");
  }
  if (tenant.slug !== confirmedSlug.trim()) {
    throw new AppError(400, "SLUG_MISMATCH", "Typed slug does not match the tenant's slug.");
  }

  const now = new Date();
  const scheduledPurgeAt = new Date(now.getTime() + GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000);

  await db
    .update(tenants)
    .set({
      status: "PENDING_DELETION",
      pendingDeletionAt: now,
      scheduledPurgeAt,
      readyToPurge: false,
      readyToPurgeAt: null,
      deletionNoticesSent: [],
      deletionRequestedByAdminId: actorAdminId,
    })
    .where(eq(tenants.id, id));

  try {
    const admins = await getTenantAdmins(id);
    await Promise.all(
      admins.map((a) => notify.notifyDeletionScheduled(a.email, a.name, tenant.name, scheduledPurgeAt))
    );
    await notify.notifyDeletionScheduledInternal(tenant.name, tenant.slug, scheduledPurgeAt);
    await db.update(tenants).set({ deletionNoticesSent: [1] }).where(eq(tenants.id, id));
  } catch (err) {
    console.error(`[tenant] failed to send initial deletion notice for ${tenant.slug}`, err);
  }

  return db.query.tenants.findFirst({
    where: (t, { eq }) => eq(t.id, id),
    with: { plan: { columns: PLAN_COLUMNS } },
  });
}

/**
 * PENDING_DELETION → SUSPENDED. No extra confirmation friction — this is the
 * safe direction. Lands on SUSPENDED (not ACTIVE) since cancelling a deletion
 * doesn't resolve whatever originally caused the suspension.
 *
 * @throws AppError 409 if the tenant isn't currently PENDING_DELETION.
 */
export async function cancelPendingDeletion(id: string, actorAdminId: string): Promise<unknown> {
  const tenant = await getTenantRawById(id);

  if (tenant.status !== "PENDING_DELETION") {
    throw new AppError(409, "INVALID_STATE", "Tenant is not pending deletion.");
  }

  await db
    .update(tenants)
    .set({
      status: "SUSPENDED",
      pendingDeletionAt: null,
      scheduledPurgeAt: null,
      readyToPurge: false,
      readyToPurgeAt: null,
    })
    .where(eq(tenants.id, id));

  void actorAdminId; // reserved for a future audit-log entry; not yet persisted anywhere

  const admins = await getTenantAdmins(id);
  await Promise.all(admins.map((a) => notify.notifyDeletionCancelled(a.email, a.name, tenant.name)));

  return db.query.tenants.findFirst({
    where: (t, { eq }) => eq(t.id, id),
    with: { plan: { columns: PLAN_COLUMNS } },
  });
}

/**
 * Daily sweep — sends day-1/15/25 warning notices and flags tenants whose
 * 30-day grace period has elapsed as "ready to purge". Never purges anything
 * itself; that always requires a separate, explicit purgeTenant() call.
 * Intended to run as a scheduled one-off task (see scripts/runDeletionSweep.ts).
 */
export async function runDeletionSweep(): Promise<void> {
  const now = new Date();
  const pending = await db.select().from(tenants).where(eq(tenants.status, "PENDING_DELETION"));

  for (const tenant of pending) {
    if (!tenant.pendingDeletionAt) continue;

    const daysElapsed = Math.floor((now.getTime() - tenant.pendingDeletionAt.getTime()) / 86_400_000);
    const noticesSent = tenant.deletionNoticesSent ?? [];
    const due = NOTICE_DAYS.filter((day) => daysElapsed >= day && !noticesSent.includes(day));

    if (due.length > 0) {
      const admins = await getTenantAdmins(tenant.id);
      for (const day of due) {
        const daysRemaining = GRACE_PERIOD_DAYS - day;
        await Promise.all(
          admins.map((a) => notify.notifyDeletionWarning(a.email, a.name, tenant.name, daysRemaining))
        );
        await notify.notifyDeletionWarningInternal(tenant.name, tenant.slug, daysRemaining);
      }
      await db
        .update(tenants)
        .set({ deletionNoticesSent: [...noticesSent, ...due] })
        .where(eq(tenants.id, tenant.id));
    }

    if (!tenant.readyToPurge && tenant.scheduledPurgeAt && now >= tenant.scheduledPurgeAt) {
      await db
        .update(tenants)
        .set({ readyToPurge: true, readyToPurgeAt: now })
        .where(eq(tenants.id, tenant.id));
      await notify.notifyReadyToPurge(tenant.name, tenant.slug);
    }
  }

  console.log(`[sweep] processed ${pending.length} PENDING_DELETION tenant(s)`);
}

/**
 * Executes the actual purge — the only path to DELETED. Every step is
 * idempotent, so this is safe to re-run end-to-end if the process crashes
 * partway through (a schema DROP IF EXISTS / an already-empty S3 prefix /
 * re-flagging DELETED are all no-ops on a second attempt).
 *
 * Normal lane: requires PENDING_DELETION + readyToPurge (30 days elapsed and
 * sweep-flagged). GDPR lane (skipGracePeriod: true): callable from any
 * non-DELETED status, bypasses both checks, but still requires the slug match.
 *
 * The tenants row is kept as a DELETED tombstone (not hard-deleted) — its
 * schema and S3 objects are what actually get purged. tenant_users/templates
 * rows are deleted explicitly as step 1 because the tombstone design means
 * their normal onDelete:cascade never fires (that only triggers on an actual
 * DELETE FROM tenants), so without this step their PII would survive under a
 * "purged" tenant forever — which would make the GDPR lane misleading.
 */
export async function purgeTenant(
  id: string,
  confirmedSlug: string,
  opts: { skipGracePeriod?: boolean; reason?: string; actorAdminId: string }
): Promise<void> {
  const tenant = await getTenantRawById(id);

  if (tenant.slug !== confirmedSlug.trim()) {
    throw new AppError(400, "SLUG_MISMATCH", "Typed slug does not match the tenant's slug.");
  }
  if (tenant.status === "DELETED") {
    throw new AppError(409, "ALREADY_DELETED", "Tenant has already been purged.");
  }
  if (!opts.skipGracePeriod) {
    if (tenant.status !== "PENDING_DELETION") {
      throw new AppError(409, "INVALID_STATE", "Tenant must be in PENDING_DELETION to purge.");
    }
    if (!tenant.readyToPurge) {
      throw new AppError(409, "GRACE_PERIOD_NOT_ELAPSED", "The 30-day grace period has not elapsed yet.");
    }
  }

  const { slug } = tenant;
  console.log(
    `[purge] starting purge for ${id} (${slug}) reason=${opts.reason ?? "STANDARD"} skipGrace=${!!opts.skipGracePeriod}`
  );

  // Step 1 — scrub PII in the public schema first (plain DML, safe in a transaction).
  await db.transaction(async (tx) => {
    await tx.delete(tenantUsers).where(eq(tenantUsers.tenantId, id));
    await tx.delete(templates).where(eq(templates.tenantId, id));
  });

  // Step 2 — drop the per-tenant Postgres schema. DDL, standalone, idempotent (IF EXISTS).
  try {
    await db.execute(sql.raw(`DROP SCHEMA IF EXISTS "tenant_${slug}" CASCADE`));
  } catch (err) {
    console.error(`[purge] schema drop failed for ${slug}`, err);
    throw new AppError(500, "PURGE_SCHEMA_FAILED", "Failed to drop tenant schema. Safe to re-run purge.");
  }

  // Step 3 — batch-delete S3 objects under tenant-{slug}/ (hyphen, not the schema's underscore).
  try {
    await purgeTenantS3Objects(slug);
  } catch (err) {
    console.error(`[purge] S3 purge failed for ${slug}`, err);
    throw new AppError(500, "PURGE_S3_FAILED", "Schema dropped but S3 cleanup failed. Safe to re-run purge.");
  }

  // Step 4 — tombstone the tenants row last, only once everything destructive succeeded.
  await db
    .update(tenants)
    .set({
      status: "DELETED",
      deletedAt: new Date(),
      readyToPurge: false,
      deletionReason: opts.reason ?? tenant.deletionReason ?? "STANDARD",
      purgeConfirmedByAdminId: opts.actorAdminId,
    })
    .where(eq(tenants.id, id));

  console.log(`[purge] completed purge for ${id} (${slug})`);
}
