/**
 * src/services/tenantService.ts
 *
 * Business logic for tenant (architectural firm) management.
 *
 * All tenant CRUD operations live here. Controllers never query the database
 * directly — they delegate entirely to this service layer.
 */

import { eq, ne, or, ilike, and, count, desc } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { db } from "../config/database";
import { tenants, tenantUsers, pricingPlans, TenantStatus } from "../db/schema";
import { AppError } from "../middleware/errorHandler";
import { CreateTenantDto, UpdateTenantDto } from "../types";
import { provisionTenantSchema } from "./tenantProvisioningService";

/** bcrypt rounds for hashing tenant admin passwords at onboarding. */
const SALT_ROUNDS = 10;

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

  // Check domain uniqueness — domain is used to identify the tenant at login
  const [domainConflict] = await db
    .select({ id: tenants.id })
    .from(tenants)
    .where(eq(tenants.domain, dto.domain.trim().toLowerCase()))
    .limit(1);

  if (domainConflict) {
    throw new AppError(
      409,
      "DOMAIN_IN_USE",
      `A tenant with domain "${dto.domain}" already exists.`
    );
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
        domain: dto.domain.trim().toLowerCase(),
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

  if (dto.domain) {
    const [conflict] = await db
      .select({ id: tenants.id })
      .from(tenants)
      .where(
        and(
          eq(tenants.domain, dto.domain.trim().toLowerCase()),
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

  await db
    .update(tenants)
    .set({
      ...(dto.name && { name: dto.name.trim() }),
      ...(dto.email && { email: dto.email.toLowerCase().trim() }),
      ...(dto.phone !== undefined && { phone: dto.phone?.trim() ?? null }),
      ...(dto.address !== undefined && { address: dto.address?.trim() ?? null }),
      ...(dto.planId !== undefined && { planId: dto.planId }),
      ...(dto.logo !== undefined && { logo: dto.logo ?? null }),
      ...(dto.domain && { domain: dto.domain.trim().toLowerCase() }),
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
 *
 * @param id     - Tenant primary key.
 * @param status - New TenantStatus value.
 * @returns      Updated tenant record with plan.
 * @throws       AppError 404 if the tenant does not exist.
 */
export async function updateTenantStatus(
  id: string,
  status: TenantStatus
): Promise<unknown> {
  await getTenantById(id);

  await db.update(tenants).set({ status }).where(eq(tenants.id, id));

  return db.query.tenants.findFirst({
    where: (t, { eq }) => eq(t.id, id),
    with: { plan: { columns: PLAN_COLUMNS } },
  });
}

/**
 * Permanently deletes a tenant and all their users (CASCADE enforced by DB).
 *
 * @param id - Tenant primary key.
 * @throws   AppError 404 if the tenant does not exist.
 */
export async function deleteTenant(id: string): Promise<void> {
  await getTenantById(id);
  await db.delete(tenants).where(eq(tenants.id, id));
}
