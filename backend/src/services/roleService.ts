/**
 * src/services/roleService.ts
 *
 * Business logic for role management via the admin console.
 *
 * These are system-wide role definitions (tenantId = NULL), managed by Xovo
 * Systems admins and visible to every tenant. This service never touches a
 * tenant's own custom roles (tenantId = <id>) — those are managed entirely
 * through tenantRoleService.ts via the tenant portal.
 *
 * isSystem = true  → seeded by Xovo Systems; API delete/edit is blocked (403).
 * isSystem = false → custom platform-wide roles; freely creatable and deletable.
 */

import { eq, asc, desc, and, ne, isNull } from "drizzle-orm";
import { db } from "../config/database";
import { roles } from "../db/schema";
import { AppError } from "../middleware/errorHandler";
import { CreateRoleDto, UpdateRoleDto } from "../types";

// ── Read ─────────────────────────────────────────────────────────────────────

/**
 * Returns all system roles — system roles first, then custom platform-wide
 * roles alphabetically. Never includes any tenant's own custom roles.
 *
 * @returns Array of all system role records.
 */
export async function listRoles(): Promise<unknown[]> {
  return db.query.roles.findMany({
    where: isNull(roles.tenantId),
    orderBy: [desc(roles.isSystem), asc(roles.name)],
  });
}

/**
 * Returns a single system role by its primary key.
 *
 * @param id - Role primary key.
 * @returns  Full role record.
 * @throws   AppError 404 if no matching system role is found.
 */
export async function getRoleById(id: string): Promise<unknown> {
  const role = await db.query.roles.findFirst({
    where: (r, { eq, and, isNull }) => and(eq(r.id, id), isNull(r.tenantId)),
  });

  if (!role) {
    throw new AppError(404, "ROLE_NOT_FOUND", `Role with ID "${id}" not found.`);
  }

  return role;
}

// ── Write ─────────────────────────────────────────────────────────────────────

/**
 * Creates a new custom platform-wide role (tenantId = NULL).
 * Custom roles always have isSystem = false — system roles are only created via seed.
 *
 * @param dto - Validated role creation data (name required, description optional).
 * @returns   Newly created role record.
 * @throws    AppError 409 if a system role with the same name already exists.
 */
export async function createRole(dto: CreateRoleDto): Promise<unknown> {
  const [existing] = await db
    .select({ id: roles.id })
    .from(roles)
    .where(and(eq(roles.name, dto.name.trim()), isNull(roles.tenantId)))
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
      tenantId: null,
      name: dto.name.trim(),
      description: dto.description?.trim() ?? null,
      isSystem: false, // custom roles created via API are never system roles
    })
    .returning();

  return created;
}

/**
 * Updates a system role's name or description.
 * The isSystem flag cannot be changed via this method — only the seeder sets it.
 *
 * @param id  - Role primary key.
 * @param dto - Partial update data.
 * @returns   Updated role record.
 * @throws    AppError 404 if the role does not exist (or belongs to a tenant).
 * @throws    AppError 409 if the new name conflicts with an existing system role.
 */
export async function updateRole(
  id: string,
  dto: UpdateRoleDto
): Promise<unknown> {
  await getRoleById(id); // throws 404 if missing or tenant-owned

  if (dto.name) {
    const [conflict] = await db
      .select({ id: roles.id })
      .from(roles)
      .where(and(eq(roles.name, dto.name.trim()), isNull(roles.tenantId), ne(roles.id, id)))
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
    .where(and(eq(roles.id, id), isNull(roles.tenantId)))
    .returning();

  return updated;
}

/**
 * Permanently deletes a custom system role.
 * isSystem = true roles are protected and cannot be deleted via the API.
 *
 * @param id - Role primary key.
 * @throws   AppError 404 if the role does not exist (or belongs to a tenant).
 * @throws   AppError 403 if the role is a system role.
 */
export async function deleteRole(id: string): Promise<void> {
  const role = await db.query.roles.findFirst({
    where: (r, { eq, and, isNull }) => and(eq(r.id, id), isNull(r.tenantId)),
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

  await db.delete(roles).where(and(eq(roles.id, id), isNull(roles.tenantId)));
}
