/**
 * src/services/pricingService.ts
 *
 * Business logic for pricing plan management.
 *
 * Pricing plans are subscription tiers created and managed exclusively by
 * Xovo Systems admins and then assigned to tenant accounts.
 *
 * The tenant count per plan is computed via a LEFT JOIN + COUNT aggregate
 * so a single query returns both the plan data and how many tenants are subscribed.
 */

import { eq, asc, count, sql } from "drizzle-orm";
import { db } from "../config/database";
import { pricingPlans, tenants } from "../db/schema";
import { AppError } from "../middleware/errorHandler";
import { CreatePricingPlanDto, UpdatePricingPlanDto } from "../types";

/**
 * Internal helper: runs a SELECT that fetches pricing plans with their
 * subscriber count in a single query (LEFT JOIN → GROUP BY → COUNT).
 *
 * The result is reshaped to include `_count: { tenants: number }` to match
 * the expected API response shape.
 *
 * @param activeOnly - When true, only plans with isActive = true are returned.
 */
async function fetchPlansWithCount(
  activeOnly: boolean
): Promise<unknown[]> {
  const rows = await db
    .select({
      id: pricingPlans.id,
      name: pricingPlans.name,
      description: pricingPlans.description,
      price: pricingPlans.price,
      currency: pricingPlans.currency,
      maxUsers: pricingPlans.maxUsers,
      maxProjects: pricingPlans.maxProjects,
      features: pricingPlans.features,
      isActive: pricingPlans.isActive,
      createdAt: pricingPlans.createdAt,
      updatedAt: pricingPlans.updatedAt,
      /** COUNT aggregate — cast to int because PostgreSQL returns it as bigint string. */
      tenantCount: sql<number>`cast(count(${tenants.id}) as int)`,
    })
    .from(pricingPlans)
    .leftJoin(tenants, eq(tenants.planId, pricingPlans.id))
    .where(activeOnly ? eq(pricingPlans.isActive, true) : undefined)
    .groupBy(pricingPlans.id)
    .orderBy(asc(pricingPlans.price));

  // Reshape: move tenantCount into _count.tenants to match the API contract
  return rows.map(({ tenantCount, ...plan }) => ({
    ...plan,
    _count: { tenants: tenantCount },
  }));
}

// ── Read operations ──────────────────────────────────────────────────────────

/**
 * Returns all pricing plans ordered cheapest-first, each with a tenant count.
 *
 * @param includeInactive - When true, deactivated plans are included.
 * @returns               Array of pricing plans with `_count.tenants`.
 */
export async function listPricingPlans(
  includeInactive: boolean = false
): Promise<unknown[]> {
  return fetchPlansWithCount(!includeInactive);
}

/**
 * Retrieves a single pricing plan by its primary key, with tenant count.
 *
 * @param id - Pricing plan primary key.
 * @returns  Plan record with `_count.tenants`.
 * @throws   AppError 404 if the plan does not exist.
 */
export async function getPricingPlanById(id: string): Promise<unknown> {
  const [row] = await db
    .select({
      id: pricingPlans.id,
      name: pricingPlans.name,
      description: pricingPlans.description,
      price: pricingPlans.price,
      currency: pricingPlans.currency,
      maxUsers: pricingPlans.maxUsers,
      maxProjects: pricingPlans.maxProjects,
      features: pricingPlans.features,
      isActive: pricingPlans.isActive,
      createdAt: pricingPlans.createdAt,
      updatedAt: pricingPlans.updatedAt,
      tenantCount: sql<number>`cast(count(${tenants.id}) as int)`,
    })
    .from(pricingPlans)
    .leftJoin(tenants, eq(tenants.planId, pricingPlans.id))
    .where(eq(pricingPlans.id, id))
    .groupBy(pricingPlans.id);

  if (!row) {
    throw new AppError(
      404,
      "PLAN_NOT_FOUND",
      `Pricing plan with ID "${id}" not found.`
    );
  }

  const { tenantCount, ...plan } = row;
  return { ...plan, _count: { tenants: tenantCount } };
}

// ── Write operations ─────────────────────────────────────────────────────────

/**
 * Creates a new pricing plan.
 *
 * @param dto - Validated plan creation data.
 * @returns   Newly created pricing plan.
 * @throws    AppError 409 if a plan with the same name already exists.
 */
export async function createPricingPlan(
  dto: CreatePricingPlanDto
): Promise<unknown> {
  const [nameConflict] = await db
    .select({ id: pricingPlans.id })
    .from(pricingPlans)
    .where(eq(pricingPlans.name, dto.name.trim()))
    .limit(1);

  if (nameConflict) {
    throw new AppError(
      409,
      "PLAN_NAME_IN_USE",
      `A pricing plan named "${dto.name}" already exists.`
    );
  }

  const [created] = await db
    .insert(pricingPlans)
    .values({
      name: dto.name.trim(),
      description: dto.description?.trim() ?? null,
      price: String(dto.price),
      currency: dto.currency ?? "INR",
      maxUsers: dto.maxUsers ?? null,
      maxProjects: dto.maxProjects ?? null,
      features: dto.features ?? [],
      isActive: true,
    })
    .returning();

  return { ...created, _count: { tenants: 0 } };
}

/**
 * Updates an existing pricing plan.
 * Only fields present in the DTO are modified.
 *
 * @param id  - Pricing plan primary key.
 * @param dto - Partial update data.
 * @returns   Updated pricing plan with tenant count.
 * @throws    AppError 404 if the plan does not exist.
 * @throws    AppError 409 if the new name conflicts with another plan.
 */
export async function updatePricingPlan(
  id: string,
  dto: UpdatePricingPlanDto
): Promise<unknown> {
  await getPricingPlanById(id); // throws 404 if missing

  if (dto.name) {
    const [nameConflict] = await db
      .select({ id: pricingPlans.id })
      .from(pricingPlans)
      .where(
        sql`${pricingPlans.name} = ${dto.name.trim()} and ${pricingPlans.id} != ${id}`
      )
      .limit(1);

    if (nameConflict) {
      throw new AppError(
        409,
        "PLAN_NAME_IN_USE",
        `A pricing plan named "${dto.name}" already exists.`
      );
    }
  }

  await db
    .update(pricingPlans)
    .set({
      ...(dto.name && { name: dto.name.trim() }),
      ...(dto.description !== undefined && {
        description: dto.description?.trim() ?? null,
      }),
      ...(dto.price !== undefined && { price: String(dto.price) }),
      ...(dto.currency && { currency: dto.currency }),
      ...(dto.maxUsers !== undefined && { maxUsers: dto.maxUsers }),
      ...(dto.maxProjects !== undefined && { maxProjects: dto.maxProjects }),
      ...(dto.features !== undefined && { features: dto.features }),
      ...(dto.isActive !== undefined && { isActive: dto.isActive }),
    })
    .where(eq(pricingPlans.id, id));

  return getPricingPlanById(id);
}

/**
 * Deactivates a pricing plan (soft-delete).
 * Existing tenant subscriptions are unaffected — the plan is hidden from
 * new-tenant flows but preserved for historical reporting.
 *
 * @param id - Pricing plan primary key.
 * @returns  The now-inactive plan.
 * @throws   AppError 404 if the plan does not exist.
 */
export async function deactivatePricingPlan(id: string): Promise<unknown> {
  await getPricingPlanById(id);

  await db
    .update(pricingPlans)
    .set({ isActive: false })
    .where(eq(pricingPlans.id, id));

  return getPricingPlanById(id);
}

/**
 * Permanently deletes a pricing plan.
 * Blocked if any tenants are currently subscribed.
 * Use deactivatePricingPlan instead when subscribers exist.
 *
 * @param id - Pricing plan primary key.
 * @throws   AppError 404 if the plan does not exist.
 * @throws   AppError 409 if one or more tenants are subscribed to this plan.
 */
export async function deletePricingPlan(id: string): Promise<void> {
  // Single query returns both plan metadata and subscriber count
  const [row] = await db
    .select({
      id: pricingPlans.id,
      name: pricingPlans.name,
      tenantCount: sql<number>`cast(count(${tenants.id}) as int)`,
    })
    .from(pricingPlans)
    .leftJoin(tenants, eq(tenants.planId, pricingPlans.id))
    .where(eq(pricingPlans.id, id))
    .groupBy(pricingPlans.id);

  if (!row) {
    throw new AppError(
      404,
      "PLAN_NOT_FOUND",
      `Pricing plan with ID "${id}" not found.`
    );
  }

  if (row.tenantCount > 0) {
    throw new AppError(
      409,
      "PLAN_IN_USE",
      `Cannot delete plan "${row.name}" — ${row.tenantCount} tenant(s) are subscribed. Deactivate it instead.`
    );
  }

  await db.delete(pricingPlans).where(eq(pricingPlans.id, id));
}
