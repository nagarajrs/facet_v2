/**
 * src/services/roleService.ts
 *
 * Business logic for role management.
 *
 * Roles are system-wide definitions that tenant admins will assign to their
 * staff when the tenant portal is built. Xovo Systems admins manage these
 * via the admin console.
 *
 * System roles (isSystem = true) are seeded by the database seeder and are
 * protected — they cannot be deleted via the API.
 */

import { prisma } from "../config/database";
import { AppError } from "../middleware/errorHandler";
import { CreateRoleDto, UpdateRoleDto } from "../types";

// ── Read ─────────────────────────────────────────────────────────────────────

/**
 * Returns all roles ordered alphabetically by name.
 * System roles are listed first so they are always visible at the top.
 *
 * @returns Array of all role records.
 */
export async function listRoles(): Promise<unknown[]> {
  return prisma.role.findMany({
    orderBy: [
      { isSystem: "desc" }, // system roles first
      { name: "asc" },
    ],
  });
}

/**
 * Returns a single role by its CUID.
 *
 * @param id - The role's primary key.
 * @returns  The full role record.
 * @throws   AppError 404 if no role is found.
 */
export async function getRoleById(id: string): Promise<unknown> {
  const role = await prisma.role.findUnique({ where: { id } });
  if (!role) {
    throw new AppError(404, "ROLE_NOT_FOUND", `Role with ID "${id}" not found.`);
  }
  return role;
}

// ── Write ─────────────────────────────────────────────────────────────────────

/**
 * Creates a new custom role.
 * Custom roles always have isSystem = false — system roles are seeded only.
 *
 * @param dto - Validated role creation data.
 * @returns   The newly created role record.
 * @throws    AppError 409 if a role with the same name already exists.
 */
export async function createRole(dto: CreateRoleDto): Promise<unknown> {
  /** Check for name collision before insert to provide a clear error. */
  const existing = await prisma.role.findUnique({
    where: { name: dto.name.trim() },
    select: { id: true },
  });
  if (existing) {
    throw new AppError(409, "ROLE_NAME_IN_USE", `A role named "${dto.name}" already exists.`);
  }

  return prisma.role.create({
    data: {
      name: dto.name.trim(),
      description: dto.description?.trim() ?? null,
      isSystem: false, // custom roles created via API are never system roles
    },
  });
}

/**
 * Updates a role's name or description.
 * The isSystem flag cannot be changed via this method.
 *
 * @param id  - The role's primary key.
 * @param dto - Partial update data.
 * @returns   The updated role record.
 * @throws    AppError 404 if the role does not exist.
 * @throws    AppError 409 if the new name conflicts with an existing role.
 */
export async function updateRole(
  id: string,
  dto: UpdateRoleDto
): Promise<unknown> {
  await getRoleById(id); // ensures 404 if missing

  /** Check for name collision if the name is being changed. */
  if (dto.name) {
    const conflict = await prisma.role.findFirst({
      where: { name: dto.name.trim(), NOT: { id } },
      select: { id: true },
    });
    if (conflict) {
      throw new AppError(409, "ROLE_NAME_IN_USE", `A role named "${dto.name}" already exists.`);
    }
  }

  return prisma.role.update({
    where: { id },
    data: {
      ...(dto.name && { name: dto.name.trim() }),
      ...(dto.description !== undefined && { description: dto.description?.trim() ?? null }),
    },
  });
}

/**
 * Permanently deletes a custom role.
 * System roles (isSystem = true) are protected and cannot be deleted.
 *
 * @param id - The role's primary key.
 * @throws   AppError 404 if the role does not exist.
 * @throws   AppError 403 if the role is a system role.
 */
export async function deleteRole(id: string): Promise<void> {
  const role = await prisma.role.findUnique({ where: { id } });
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
  await prisma.role.delete({ where: { id } });
}
