/**
 * src/services/employeeService.ts
 *
 * Business logic for tenant employee (tenant_users) management.
 * All operations are scoped to the authenticated tenant — tenantId is always
 * required so one tenant can never read or modify another's users.
 *
 * RBAC is enforced at the route/middleware layer:
 *   - listEmployees / listRoles  → any authenticated tenant user
 *   - createEmployee / updateEmployee / toggleStatus → admin or HR Manager only
 */

import bcrypt from "bcryptjs";
import { eq, and, ne, or, isNull } from "drizzle-orm";
import { db } from "../config/database";
import { tenantUsers, roles } from "../db/schema";
import { AppError } from "../middleware/errorHandler";
import { CreateEmployeeDto, UpdateEmployeeDto } from "../types";

const SALT_ROUNDS = 10;

/** Client access is granted only via the client-invitation flow, never as an employee's tenant-wide role. */
const CLIENT_ROLE_NAME = "Client";

async function assertNotClientRole(roleId: string | null | undefined): Promise<void> {
  if (!roleId) return;
  const [role] = await db.select({ name: roles.name }).from(roles).where(eq(roles.id, roleId)).limit(1);
  if (role?.name === CLIENT_ROLE_NAME) {
    throw new AppError(
      400,
      "USE_INVITE_FLOW",
      "The Client role cannot be assigned to employees; use the client invitation flow instead."
    );
  }
}

// ── Employee row type (with joined role name) ─────────────────────────────────

export interface EmployeeRow {
  id: string;
  name: string;
  email: string;
  isAdmin: boolean;
  isActive: boolean;
  roleId: string | null;
  roleName: string | null;
  createdAt: Date;
  updatedAt: Date;
}

// ── List ──────────────────────────────────────────────────────────────────────

/**
 * Returns all employees belonging to the tenant — both active and inactive —
 * joined with the role name. Used by the Employee Masters management page.
 */
export async function listEmployees(tenantId: string): Promise<EmployeeRow[]> {
  return db
    .select({
      id: tenantUsers.id,
      name: tenantUsers.name,
      email: tenantUsers.email,
      isAdmin: tenantUsers.isAdmin,
      isActive: tenantUsers.isActive,
      roleId: tenantUsers.roleId,
      roleName: roles.name,
      createdAt: tenantUsers.createdAt,
      updatedAt: tenantUsers.updatedAt,
    })
    .from(tenantUsers)
    .leftJoin(roles, eq(tenantUsers.roleId, roles.id))
    .where(eq(tenantUsers.tenantId, tenantId))
    .orderBy(tenantUsers.createdAt);
}

// ── Create ─────────────────────────────────────────────────────────────────────

/**
 * Creates a new employee account within the tenant.
 * Validates email uniqueness before inserting.
 *
 * @param tenantId    - Scopes the new user to this tenant.
 * @param dto         - Employee data including plain-text password.
 * @param callerAdmin - True when the caller is an admin — allows setting isAdmin.
 */
export async function createEmployee(
  tenantId: string,
  dto: CreateEmployeeDto,
  callerAdmin: boolean
): Promise<EmployeeRow> {
  const email = dto.email.toLowerCase().trim();

  // Ensure email is unique within this tenant
  const [existing] = await db
    .select({ id: tenantUsers.id })
    .from(tenantUsers)
    .where(and(eq(tenantUsers.tenantId, tenantId), eq(tenantUsers.email, email)))
    .limit(1);

  if (existing) {
    throw new AppError(
      409,
      "EMAIL_IN_USE",
      "An employee with this email already exists in your organisation."
    );
  }

  await assertNotClientRole(dto.roleId);

  const hashedPassword = await bcrypt.hash(dto.password, SALT_ROUNDS);

  // Only admins may create admin accounts
  const isAdmin = callerAdmin ? (dto.isAdmin ?? false) : false;

  const [inserted] = await db
    .insert(tenantUsers)
    .values({
      tenantId,
      name: dto.name.trim(),
      email,
      password: hashedPassword,
      isAdmin,
      roleId: dto.roleId ?? null,
      isActive: true,
    })
    .returning({
      id: tenantUsers.id,
      name: tenantUsers.name,
      email: tenantUsers.email,
      isAdmin: tenantUsers.isAdmin,
      isActive: tenantUsers.isActive,
      roleId: tenantUsers.roleId,
      createdAt: tenantUsers.createdAt,
      updatedAt: tenantUsers.updatedAt,
    });

  // Resolve role name for the response
  const roleName = await resolveRoleName(inserted.roleId);

  return { ...inserted, roleName };
}

// ── Update ─────────────────────────────────────────────────────────────────────

/**
 * Updates mutable fields on an existing employee record.
 * Password is only hashed and updated when a non-empty string is provided.
 *
 * @param tenantId    - Scopes the lookup to this tenant (prevents cross-tenant writes).
 * @param userId      - Primary key of the employee to update.
 * @param dto         - Partial update payload.
 * @param callerAdmin    - Only admins may change the isAdmin flag.
 * @param currentUserId  - Caller's own user ID — blocks self-removal of Admin Access.
 */
export async function updateEmployee(
  tenantId: string,
  userId: string,
  dto: UpdateEmployeeDto,
  callerAdmin: boolean,
  currentUserId: string
): Promise<EmployeeRow> {
  // Verify the employee exists in this tenant
  const [existing] = await db
    .select({ id: tenantUsers.id, email: tenantUsers.email, isAdmin: tenantUsers.isAdmin })
    .from(tenantUsers)
    .where(and(eq(tenantUsers.tenantId, tenantId), eq(tenantUsers.id, userId)))
    .limit(1);

  if (!existing) {
    throw new AppError(404, "NOT_FOUND", "Employee not found.");
  }

  if (callerAdmin && dto.isAdmin === false && userId === currentUserId && existing.isAdmin) {
    throw new AppError(
      400,
      "SELF_ADMIN_REMOVAL",
      "You cannot remove your own Admin Access."
    );
  }

  if (dto.roleId !== undefined) {
    await assertNotClientRole(dto.roleId);
  }

  // Email uniqueness — exclude self
  if (dto.email) {
    const email = dto.email.toLowerCase().trim();
    const [conflict] = await db
      .select({ id: tenantUsers.id })
      .from(tenantUsers)
      .where(
        and(
          eq(tenantUsers.tenantId, tenantId),
          eq(tenantUsers.email, email),
          ne(tenantUsers.id, userId)
        )
      )
      .limit(1);

    if (conflict) {
      throw new AppError(
        409,
        "EMAIL_IN_USE",
        "Another employee already uses this email address."
      );
    }
  }

  // Build the update payload with only the provided fields
  const updateData: Partial<typeof tenantUsers.$inferInsert> = {};

  if (dto.name !== undefined) updateData.name = dto.name.trim();
  if (dto.email !== undefined) updateData.email = dto.email.toLowerCase().trim();
  if (dto.roleId !== undefined) updateData.roleId = dto.roleId;
  if (dto.password && dto.password.trim()) {
    updateData.password = await bcrypt.hash(dto.password, SALT_ROUNDS);
  }
  // Only admins can change the isAdmin flag
  if (callerAdmin && dto.isAdmin !== undefined) {
    updateData.isAdmin = dto.isAdmin;
  }

  const [updated] = await db
    .update(tenantUsers)
    .set(updateData)
    .where(and(eq(tenantUsers.tenantId, tenantId), eq(tenantUsers.id, userId)))
    .returning({
      id: tenantUsers.id,
      name: tenantUsers.name,
      email: tenantUsers.email,
      isAdmin: tenantUsers.isAdmin,
      isActive: tenantUsers.isActive,
      roleId: tenantUsers.roleId,
      createdAt: tenantUsers.createdAt,
      updatedAt: tenantUsers.updatedAt,
    });

  const roleName = await resolveRoleName(updated.roleId);
  return { ...updated, roleName };
}

// ── Toggle status ─────────────────────────────────────────────────────────────

/**
 * Activates or deactivates an employee account.
 * A user cannot deactivate their own account.
 *
 * @param tenantId       - Tenant scope.
 * @param userId         - Target employee.
 * @param isActive       - New status value.
 * @param currentUserId  - Caller's own user ID — blocks self-deactivation.
 */
export async function toggleEmployeeStatus(
  tenantId: string,
  userId: string,
  isActive: boolean,
  currentUserId: string
): Promise<EmployeeRow> {
  if (!isActive && userId === currentUserId) {
    throw new AppError(
      400,
      "SELF_DEACTIVATION",
      "You cannot deactivate your own account."
    );
  }

  const [employee] = await db
    .select({ id: tenantUsers.id })
    .from(tenantUsers)
    .where(and(eq(tenantUsers.tenantId, tenantId), eq(tenantUsers.id, userId)))
    .limit(1);

  if (!employee) {
    throw new AppError(404, "NOT_FOUND", "Employee not found.");
  }

  const [updated] = await db
    .update(tenantUsers)
    .set({ isActive })
    .where(and(eq(tenantUsers.tenantId, tenantId), eq(tenantUsers.id, userId)))
    .returning({
      id: tenantUsers.id,
      name: tenantUsers.name,
      email: tenantUsers.email,
      isAdmin: tenantUsers.isAdmin,
      isActive: tenantUsers.isActive,
      roleId: tenantUsers.roleId,
      createdAt: tenantUsers.createdAt,
      updatedAt: tenantUsers.updatedAt,
    });

  const roleName = await resolveRoleName(updated.roleId);
  return { ...updated, roleName };
}

// ── Roles list (for form dropdowns) ──────────────────────────────────────────

/**
 * Returns every role visible to this tenant — system roles plus the
 * tenant's own custom roles — for the employee form's role selector.
 * Excludes "Client" — that role is only ever granted via the client invitation flow.
 */
export async function listRoles(tenantId: string): Promise<{ id: string; name: string }[]> {
  return db
    .select({ id: roles.id, name: roles.name })
    .from(roles)
    .where(and(ne(roles.name, CLIENT_ROLE_NAME), or(isNull(roles.tenantId), eq(roles.tenantId, tenantId))))
    .orderBy(roles.name);
}

// ── Helpers ───────────────────────────────────────────────────────────────────

async function resolveRoleName(roleId: string | null): Promise<string | null> {
  if (!roleId) return null;
  const [role] = await db
    .select({ name: roles.name })
    .from(roles)
    .where(eq(roles.id, roleId))
    .limit(1);
  return role?.name ?? null;
}
