/**
 * src/services/tenantRoleService.ts
 *
 * Business logic for a tenant's own custom roles (tenantId = the tenant's
 * own id), managed via the tenant portal's Role Masters page.
 *
 * Distinct from roleService.ts, which manages system-wide roles (tenantId =
 * NULL) via the admin console — this service never touches those rows
 * except to list them alongside a tenant's own roles.
 */

import { eq, and, ne, or, isNull, asc, desc } from "drizzle-orm";
import { db } from "../config/database";
import { roles } from "../db/schema";
import { AppError } from "../middleware/errorHandler";

/** "Client" is reserved — client access is only ever granted via the invite flow, never a tenant-created role. */
const CLIENT_ROLE_NAME = "Client";

export interface TenantRoleRow {
  id: string;
  tenantId: string | null;
  name: string;
  description: string | null;
  isSystem: boolean;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Returns every role visible to this tenant — system roles first, then the
 * tenant's own custom roles alphabetically. Used by the Role Masters page.
 */
export async function listRolesForTenant(tenantId: string): Promise<TenantRoleRow[]> {
  return db
    .select()
    .from(roles)
    .where(or(isNull(roles.tenantId), eq(roles.tenantId, tenantId)))
    .orderBy(desc(roles.isSystem), asc(roles.name));
}

/**
 * Creates a custom role scoped to the caller's own tenant.
 *
 * @throws AppError 400 if the name is "Client" (reserved).
 * @throws AppError 409 if this tenant already has a role with that name.
 */
export async function createTenantRole(
  tenantId: string,
  name: string,
  description?: string
): Promise<TenantRoleRow> {
  const trimmed = name.trim();

  if (trimmed.toLowerCase() === CLIENT_ROLE_NAME.toLowerCase()) {
    throw new AppError(400, "RESERVED_ROLE_NAME", `"${CLIENT_ROLE_NAME}" is a reserved role name.`);
  }

  const [existing] = await db
    .select({ id: roles.id })
    .from(roles)
    .where(and(eq(roles.tenantId, tenantId), eq(roles.name, trimmed)))
    .limit(1);

  if (existing) {
    throw new AppError(409, "ROLE_NAME_IN_USE", `A role named "${name}" already exists.`);
  }

  const [created] = await db
    .insert(roles)
    .values({
      tenantId,
      name: trimmed,
      description: description?.trim() ?? null,
      isSystem: false,
    })
    .returning();

  return created;
}

/**
 * Updates one of the caller's own custom roles.
 *
 * @throws AppError 404 if the role doesn't exist or belongs to another tenant.
 * @throws AppError 403 if the role is a system role (can't reach here in
 *         practice since system roles always have tenantId=null and the
 *         lookup below is scoped to this tenant, but asserted for clarity).
 * @throws AppError 400 if the new name is "Client" (reserved).
 * @throws AppError 409 if the new name conflicts with another of this tenant's roles.
 */
export async function updateTenantRole(
  tenantId: string,
  id: string,
  dto: { name?: string; description?: string }
): Promise<TenantRoleRow> {
  const [existing] = await db
    .select()
    .from(roles)
    .where(and(eq(roles.id, id), eq(roles.tenantId, tenantId)))
    .limit(1);

  if (!existing) {
    throw new AppError(404, "ROLE_NOT_FOUND", `Role with ID "${id}" not found.`);
  }
  if (existing.isSystem) {
    throw new AppError(403, "SYSTEM_ROLE_PROTECTED", "System roles cannot be edited.");
  }

  let trimmedName: string | undefined;
  if (dto.name) {
    trimmedName = dto.name.trim();
    if (trimmedName.toLowerCase() === CLIENT_ROLE_NAME.toLowerCase()) {
      throw new AppError(400, "RESERVED_ROLE_NAME", `"${CLIENT_ROLE_NAME}" is a reserved role name.`);
    }
    const [conflict] = await db
      .select({ id: roles.id })
      .from(roles)
      .where(and(eq(roles.tenantId, tenantId), eq(roles.name, trimmedName), ne(roles.id, id)))
      .limit(1);
    if (conflict) {
      throw new AppError(409, "ROLE_NAME_IN_USE", `A role named "${dto.name}" already exists.`);
    }
  }

  const [updated] = await db
    .update(roles)
    .set({
      ...(trimmedName && { name: trimmedName }),
      ...(dto.description !== undefined && { description: dto.description?.trim() ?? null }),
    })
    .where(and(eq(roles.id, id), eq(roles.tenantId, tenantId)))
    .returning();

  return updated;
}

/**
 * Deletes one of the caller's own custom roles.
 *
 * @throws AppError 404 if the role doesn't exist or belongs to another tenant.
 * @throws AppError 403 if the role is a system role.
 */
export async function deleteTenantRole(tenantId: string, id: string): Promise<void> {
  const [existing] = await db
    .select()
    .from(roles)
    .where(and(eq(roles.id, id), eq(roles.tenantId, tenantId)))
    .limit(1);

  if (!existing) {
    throw new AppError(404, "ROLE_NOT_FOUND", `Role with ID "${id}" not found.`);
  }
  if (existing.isSystem) {
    throw new AppError(403, "SYSTEM_ROLE_PROTECTED", "System roles cannot be deleted.");
  }

  await db.delete(roles).where(and(eq(roles.id, id), eq(roles.tenantId, tenantId)));
}
