/**
 * src/services/roleService.ts
 *
 * Business logic for role management.
 *
 * Roles are system-wide definitions that tenant admins will assign to their staff
 * when the tenant portal is built. Xovo Systems admins manage these via the console.
 *
 * isSystem = true  → seeded by Xovo Systems; API delete is blocked (403).
 * isSystem = false → custom roles; freely creatable and deletable.
 */

import { eq, asc, desc, and, ne } from "drizzle-orm";
import { db } from "../config/database";
import { roles } from "../db/schema";
import { AppError } from "../middleware/errorHandler";
import { CreateRoleDto, UpdateRoleDto } from "../types";

// ── Read ─────────────────────────────────────────────────────────────────────

/**
 * Returns all roles — system roles first, then custom roles alphabetically.
 *
 * @returns Array of all role records.
 */
export async function listRoles(): Promise<unknown[]> {
  return db.query.roles.findMany({
    orderBy: [desc(roles.isSystem), asc(roles.name)],
  });
}

/**
 * Returns a single role by its primary key.
 *
 * @param id - Role primary key.
 * @returns  Full role record.
 * @throws   AppError 404 if no role is found.
 */
export async function getRoleById(id: string): Promise<unknown> {
  const role = await db.query.roles.findFirst({
    where: (r, { eq }) => eq(r.id, id),
  });

  if (!role) {
    throw new AppError(404, "ROLE_NOT_FOUND", `Role with ID "${id}" not found.`);
  }

  return role;
}

// ── Write ─────────────────────────────────────────────────────────────────────

/**
 * Creates a new custom role.
 * Custom roles always have isSystem = false — system roles are only created via seed.
 *
 * @param dto - Validated role creation data (name required, description optional).
 * @returns   Newly created role record.
 * @throws    AppError 409 if a role with the same name already exists.
 */
export async function createRole(dto: CreateRoleDto): Promise<unknown> {
  const [existing] = await db
    .select({ id: roles.id })
    .from(roles)
    .where(eq(roles.name, dto.name.trim()))
    .limit(1);

  if (existing) {
    throw new AppError(
      409,
      "ROLE_NAME_IN_USE",
      `A role named "${dto.name}" already exists.`
    );
  }

  const [created] = await db
    .insert(roles)
    .values({
      name: dto.name.trim(),
      description: dto.description?.trim() ?? null,
      isSystem: false, // custom roles created via API are never system roles
    })
    .returning();

  return created;
}

/**
 * Updates a role's name or description.
 * The isSystem flag cannot be changed via this method — only the seeder sets it.
 *
 * @param id  - Role primary key.
 * @param dto - Partial update data.
 * @returns   Updated role record.
 * @throws    AppError 404 if the role does not exist.
 * @throws    AppError 409 if the new name conflicts with an existing role.
 */
export async function updateRole(
  id: string,
  dto: UpdateRoleDto
): Promise<unknown> {
  await getRoleById(id); // throws 404 if missing

  if (dto.name) {
    const [conflict] = await db
      .select({ id: roles.id })
      .from(roles)
      .where(and(eq(roles.name, dto.name.trim()), ne(roles.id, id)))
      .limit(1);

    if (conflict) {
      throw new AppError(
        409,
        "ROLE_NAME_IN_USE",
        `A role named "${dto.name}" already exists.`
      );
    }
  }

  const [updated] = await db
    .update(roles)
    .set({
      ...(dto.name && { name: dto.name.trim() }),
      ...(dto.description !== undefined && {
        description: dto.description?.trim() ?? null,
      }),
    })
    .where(eq(roles.id, id))
    .returning();

  return updated;
}

/**
 * Permanently deletes a custom role.
 * System roles (isSystem = true) are protected and cannot be deleted via the API.
 *
 * @param id - Role primary key.
 * @throws   AppError 404 if the role does not exist.
 * @throws   AppError 403 if the role is a system role.
 */
export async function deleteRole(id: string): Promise<void> {
  const role = await db.query.roles.findFirst({
    where: (r, { eq }) => eq(r.id, id),
  });

  if (!role) {
    throw new AppError(404, "ROLE_NOT_FOUND", `Role with ID "${id}" not found.`);
  }

  if (role.isSystem) {
    throw new AppError(
      403,
      "SYSTEM_ROLE_PROTECTED",
      `"${role.name}" is a system role and cannot be deleted.`
    );
  }

  await db.delete(roles).where(eq(roles.id, id));
}
