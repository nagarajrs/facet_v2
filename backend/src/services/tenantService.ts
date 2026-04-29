/**
 * src/services/tenantService.ts
 *
 * Business logic for tenant (architectural firm) management.
 *
 * This service is the single authoritative place for all tenant CRUD
 * operations. Controllers delegate to this layer; they do not query
 * the database directly.
 */

import { Prisma, TenantStatus } from "@prisma/client";
import bcrypt from "bcryptjs";
import { prisma } from "../config/database";
import { AppError } from "../middleware/errorHandler";
import { CreateTenantDto, UpdateTenantDto } from "../types";

/** Number of bcrypt salt rounds used when hashing tenant admin passwords. */
const SALT_ROUNDS = 10;

/**
 * Converts a firm name into a URL-safe slug.
 * Example: "Acme Architects & Partners" → "acme-architects-partners"
 *
 * @param name - The raw firm name to slugify.
 * @returns    A lowercase, hyphenated, alphanumeric slug.
 */
function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "") // remove non-alphanumeric characters
    .replace(/\s+/g, "-")          // replace whitespace with hyphens
    .replace(/-+/g, "-");          // collapse consecutive hyphens
}

/**
 * Ensures a slug is unique in the database.
 * If the base slug is already taken, appends a numeric suffix (e.g. "-2", "-3").
 *
 * @param baseSlug  - The initial slug derived from the firm name.
 * @param excludeId - Optional tenant ID to exclude (used during updates).
 * @returns         A slug that does not conflict with existing records.
 */
async function uniqueSlug(baseSlug: string, excludeId?: string): Promise<string> {
  let candidate = baseSlug;
  let counter = 1;

  while (true) {
    const existing = await prisma.tenant.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });

    // Slug is free, or belongs to the tenant being updated
    if (!existing || existing.id === excludeId) {
      return candidate;
    }

    counter += 1;
    candidate = `${baseSlug}-${counter}`;
  }
}

// ── Read operations ──────────────────────────────────────────────────────────

/**
 * Retrieves a paginated list of all tenants.
 *
 * @param page   - Page number (1-indexed).
 * @param limit  - Number of records per page (max 100).
 * @param search - Optional search string matched against name and email.
 * @returns      Object containing the tenant array and total record count.
 */
export async function listTenants(
  page: number = 1,
  limit: number = 20,
  search?: string
): Promise<{ tenants: unknown[]; total: number }> {
  // Clamp limit to prevent accidental full-table reads
  const safeLimit = Math.min(limit, 100);
  const skip = (page - 1) * safeLimit;

  // Build an optional case-insensitive search filter
  const where: Prisma.TenantWhereInput = search
    ? {
        OR: [
          { name: { contains: search, mode: "insensitive" } },
          { email: { contains: search, mode: "insensitive" } },
          { slug: { contains: search, mode: "insensitive" } },
        ],
      }
    : {};

  const [tenants, total] = await prisma.$transaction([
    prisma.tenant.findMany({
      where,
      skip,
      take: safeLimit,
      orderBy: { createdAt: "desc" },
      include: {
        // Include plan name and price for display in the tenant table
        plan: { select: { id: true, name: true, price: true, currency: true } },
      },
    }),
    prisma.tenant.count({ where }),
  ]);

  return { tenants, total };
}

/**
 * Retrieves a single tenant by its CUID.
 *
 * @param id - The tenant's primary key.
 * @returns  The full tenant record with its pricing plan.
 * @throws   AppError 404 if no tenant is found with the given ID.
 */
export async function getTenantById(id: string): Promise<unknown> {
  const tenant = await prisma.tenant.findUnique({
    where: { id },
    include: {
      plan: true,
    },
  });

  if (!tenant) {
    throw new AppError(404, "TENANT_NOT_FOUND", `Tenant with ID "${id}" not found.`);
  }

  return tenant;
}

// ── Write operations ─────────────────────────────────────────────────────────

/**
 * Creates a new tenant record AND its initial admin user in a single database transaction.
 *
 * The transaction guarantees that either both records are created successfully,
 * or neither is (preventing orphaned tenants with no admin, or orphaned admin users).
 *
 * Automatically generates a unique slug from the firm name unless one
 * is explicitly provided in the DTO.
 *
 * @param dto - Validated tenant creation data (includes adminUser sub-object).
 * @returns   The newly created tenant record (admin user is not included in response).
 * @throws    AppError 409 if the tenant email is already in use.
 * @throws    AppError 400 if the provided planId does not exist or is inactive.
 */
export async function createTenant(dto: CreateTenantDto): Promise<unknown> {
  // Verify the pricing plan exists if one was provided
  if (dto.planId) {
    const plan = await prisma.pricingPlan.findUnique({
      where: { id: dto.planId },
      select: { id: true, isActive: true },
    });
    if (!plan) {
      throw new AppError(400, "PLAN_NOT_FOUND", `Pricing plan "${dto.planId}" does not exist.`);
    }
    if (!plan.isActive) {
      throw new AppError(400, "PLAN_INACTIVE", "Cannot assign an inactive pricing plan.");
    }
  }

  // Check tenant email uniqueness before insert
  const emailConflict = await prisma.tenant.findUnique({
    where: { email: dto.email.toLowerCase().trim() },
    select: { id: true },
  });
  if (emailConflict) {
    throw new AppError(409, "EMAIL_IN_USE", `A tenant with email "${dto.email}" already exists.`);
  }

  // Generate a unique slug from the name (or use the provided one)
  const baseSlug = dto.slug ? slugify(dto.slug) : slugify(dto.name);
  const slug = await uniqueSlug(baseSlug);

  /**
   * Hash the admin password before starting the transaction.
   * bcrypt.hash is async and cannot be called inside Prisma's $transaction array API.
   * Hashing outside is safe — the hash is only stored once, inside the transaction.
   */
  const hashedAdminPassword = await bcrypt.hash(dto.adminUser.password, SALT_ROUNDS);

  /**
   * Interactive transaction — creates both the tenant and its admin user atomically.
   * If either insert fails, the entire transaction is rolled back.
   */
  return prisma.$transaction(async (tx) => {
    /** Create the tenant record first so we have its ID for the admin user. */
    const tenant = await tx.tenant.create({
      data: {
        name: dto.name.trim(),
        slug,
        email: dto.email.toLowerCase().trim(),
        domain: dto.domain.trim().toLowerCase(),
        phone: dto.phone?.trim() ?? null,
        address: dto.address?.trim() ?? null,
        planId: dto.planId ?? null,
        status: TenantStatus.TRIAL,
        logo: dto.logo ?? null,
        colorCode: dto.colorCode ?? null,
      },
      include: { plan: { select: { id: true, name: true, price: true } } },
    });

    /** Create the initial tenant admin user, linked to the new tenant. */
    await tx.tenantUser.create({
      data: {
        tenantId: tenant.id,
        name: dto.adminUser.name.trim(),
        email: dto.adminUser.email.toLowerCase().trim(),
        password: hashedAdminPassword,
        isAdmin: true,
        isActive: true,
      },
    });

    return tenant;
  });
}

/**
 * Updates an existing tenant's mutable fields.
 * Immutable fields (slug, status, createdAt) are not changeable via this method.
 *
 * @param id  - The tenant's primary key.
 * @param dto - Partial update data (only supplied fields are changed).
 * @returns   The updated tenant record.
 * @throws    AppError 404 if the tenant does not exist.
 * @throws    AppError 409 if the new email conflicts with another tenant.
 */
export async function updateTenant(
  id: string,
  dto: UpdateTenantDto
): Promise<unknown> {
  // Ensure the tenant exists before attempting an update
  await getTenantById(id);

  // Check email uniqueness if the email is being changed
  if (dto.email) {
    const emailConflict = await prisma.tenant.findFirst({
      where: {
        email: dto.email.toLowerCase().trim(),
        NOT: { id },
      },
      select: { id: true },
    });
    if (emailConflict) {
      throw new AppError(409, "EMAIL_IN_USE", `Email "${dto.email}" is already in use.`);
    }
  }

  return prisma.tenant.update({
    where: { id },
    data: {
      ...(dto.name && { name: dto.name.trim() }),
      ...(dto.email && { email: dto.email.toLowerCase().trim() }),
      ...(dto.phone !== undefined && { phone: dto.phone?.trim() ?? null }),
      ...(dto.address !== undefined && { address: dto.address?.trim() ?? null }),
      ...(dto.planId !== undefined && { planId: dto.planId }),
      /** Update logo URL — pass null to remove the existing logo. */
      ...(dto.logo !== undefined && { logo: dto.logo ?? null }),
      /** Update primary domain — domain is required so we only update when explicitly provided. */
      ...(dto.domain && { domain: dto.domain.trim().toLowerCase() }),
      /** Update brand hex color — pass null to remove. */
      ...(dto.colorCode !== undefined && { colorCode: dto.colorCode ?? null }),
    },
    include: { plan: { select: { id: true, name: true, price: true } } },
  });
}

/**
 * Changes the lifecycle status of a tenant (e.g. ACTIVE → SUSPENDED).
 *
 * @param id     - The tenant's primary key.
 * @param status - The new TenantStatus value to apply.
 * @returns      The updated tenant record.
 * @throws       AppError 404 if the tenant does not exist.
 */
export async function updateTenantStatus(
  id: string,
  status: TenantStatus
): Promise<unknown> {
  await getTenantById(id);

  return prisma.tenant.update({
    where: { id },
    data: { status },
    include: { plan: { select: { id: true, name: true, price: true } } },
  });
}

/**
 * Permanently deletes a tenant record.
 *
 * WARNING: This is a hard delete. In a production system you may want to
 * consider a soft-delete (setting status to INACTIVE) to preserve audit trails.
 *
 * @param id - The tenant's primary key.
 * @throws   AppError 404 if the tenant does not exist.
 */
export async function deleteTenant(id: string): Promise<void> {
  await getTenantById(id);
  await prisma.tenant.delete({ where: { id } });
}
