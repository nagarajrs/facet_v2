/**
 * src/services/pricingService.ts
 *
 * Business logic for pricing plan management.
 *
 * Pricing plans are subscription tiers (e.g. Starter, Professional, Enterprise)
 * that are created and managed exclusively by Xovo Systems admins and then
 * assigned to tenant accounts.
 */

import { prisma } from "../config/database";
import { AppError } from "../middleware/errorHandler";
import { CreatePricingPlanDto, UpdatePricingPlanDto } from "../types";

// ── Read operations ──────────────────────────────────────────────────────────

/**
 * Returns all pricing plans, ordered from cheapest to most expensive.
 * Includes a count of how many tenants are subscribed to each plan.
 *
 * @param includeInactive - When true, deactivated plans are included in results.
 * @returns               Array of pricing plan records with tenant counts.
 */
export async function listPricingPlans(
  includeInactive: boolean = false
): Promise<unknown[]> {
  return prisma.pricingPlan.findMany({
    where: includeInactive ? {} : { isActive: true },
    orderBy: { price: "asc" },
    include: {
      // Count the number of tenants on this plan for admin visibility
      _count: { select: { tenants: true } },
    },
  });
}

/**
 * Retrieves a single pricing plan by its CUID.
 *
 * @param id - The pricing plan's primary key.
 * @returns  The pricing plan record with tenant count.
 * @throws   AppError 404 if the plan does not exist.
 */
export async function getPricingPlanById(id: string): Promise<unknown> {
  const plan = await prisma.pricingPlan.findUnique({
    where: { id },
    include: {
      _count: { select: { tenants: true } },
    },
  });

  if (!plan) {
    throw new AppError(404, "PLAN_NOT_FOUND", `Pricing plan with ID "${id}" not found.`);
  }

  return plan;
}

// ── Write operations ─────────────────────────────────────────────────────────

/**
 * Creates a new pricing plan.
 *
 * @param dto - Validated plan creation data from the request body.
 * @returns   The newly created pricing plan record.
 * @throws    AppError 409 if a plan with the same name already exists.
 */
export async function createPricingPlan(
  dto: CreatePricingPlanDto
): Promise<unknown> {
  // Enforce unique plan names to avoid admin confusion
  const nameConflict = await prisma.pricingPlan.findUnique({
    where: { name: dto.name.trim() },
    select: { id: true },
  });
  if (nameConflict) {
    throw new AppError(
      409,
      "PLAN_NAME_IN_USE",
      `A pricing plan named "${dto.name}" already exists.`
    );
  }

  return prisma.pricingPlan.create({
    data: {
      name: dto.name.trim(),
      description: dto.description?.trim() ?? null,
      price: dto.price,
      currency: dto.currency ?? "USD",
      maxUsers: dto.maxUsers ?? null,
      maxProjects: dto.maxProjects ?? null,
      features: dto.features ?? [],
      isActive: true,
    },
  });
}

/**
 * Updates an existing pricing plan.
 * Only fields present in `dto` are modified (partial update semantics).
 *
 * @param id  - The pricing plan's primary key.
 * @param dto - Partial update data.
 * @returns   The updated pricing plan record.
 * @throws    AppError 404 if the plan does not exist.
 * @throws    AppError 409 if the new name conflicts with another plan.
 */
export async function updatePricingPlan(
  id: string,
  dto: UpdatePricingPlanDto
): Promise<unknown> {
  // Ensure plan exists
  await getPricingPlanById(id);

  // Check name uniqueness if it is being changed
  if (dto.name) {
    const nameConflict = await prisma.pricingPlan.findFirst({
      where: { name: dto.name.trim(), NOT: { id } },
      select: { id: true },
    });
    if (nameConflict) {
      throw new AppError(
        409,
        "PLAN_NAME_IN_USE",
        `A pricing plan named "${dto.name}" already exists.`
      );
    }
  }

  return prisma.pricingPlan.update({
    where: { id },
    data: {
      ...(dto.name && { name: dto.name.trim() }),
      ...(dto.description !== undefined && { description: dto.description?.trim() ?? null }),
      ...(dto.price !== undefined && { price: dto.price }),
      ...(dto.currency && { currency: dto.currency }),
      ...(dto.maxUsers !== undefined && { maxUsers: dto.maxUsers }),
      ...(dto.maxProjects !== undefined && { maxProjects: dto.maxProjects }),
      ...(dto.features !== undefined && { features: dto.features }),
      ...(dto.isActive !== undefined && { isActive: dto.isActive }),
    },
    include: { _count: { select: { tenants: true } } },
  });
}

/**
 * Deactivates a pricing plan so it can no longer be assigned to new tenants.
 * Existing tenant assignments are NOT removed — active subscriptions are unaffected.
 *
 * This is a soft-delete pattern: deactivated plans are hidden from
 * new-tenant flows but preserved for historical reporting.
 *
 * @param id - The pricing plan's primary key.
 * @returns  The updated (now inactive) plan.
 * @throws   AppError 404 if the plan does not exist.
 */
export async function deactivatePricingPlan(id: string): Promise<unknown> {
  await getPricingPlanById(id);

  return prisma.pricingPlan.update({
    where: { id },
    data: { isActive: false },
  });
}

/**
 * Permanently deletes a pricing plan.
 *
 * Blocked if any tenants are currently subscribed to prevent orphaned records.
 * Use `deactivatePricingPlan` instead when tenants exist on the plan.
 *
 * @param id - The pricing plan's primary key.
 * @throws   AppError 404 if the plan does not exist.
 * @throws   AppError 409 if tenants are subscribed to this plan.
 */
export async function deletePricingPlan(id: string): Promise<void> {
  const plan = await prisma.pricingPlan.findUnique({
    where: { id },
    include: { _count: { select: { tenants: true } } },
  });

  if (!plan) {
    throw new AppError(404, "PLAN_NOT_FOUND", `Pricing plan with ID "${id}" not found.`);
  }

  if (plan._count.tenants > 0) {
    throw new AppError(
      409,
      "PLAN_IN_USE",
      `Cannot delete plan "${plan.name}" — ${plan._count.tenants} tenant(s) are subscribed. Deactivate it instead.`
    );
  }

  await prisma.pricingPlan.delete({ where: { id } });
}
