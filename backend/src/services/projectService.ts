/**
 * src/services/projectService.ts
 *
 * Business logic for project management in per-tenant schemas.
 *
 * Each operation receives the tenant's slug from the JWT payload and uses
 * getTenantTables(slug) to scope all queries to that tenant's schema.
 *
 * The assigned PM's name is resolved via a LEFT JOIN on public.tenant_users
 * so the list/detail responses include a human-readable name without an
 * additional round-trip from the client.
 */

import { eq, ilike, or, count, desc, getTableColumns } from "drizzle-orm";
import { db } from "../config/database";
import { tenantUsers } from "../db/schema";
import { getTenantTables } from "../db/tenantSchema";
import { AppError } from "../middleware/errorHandler";
import { CreateProjectDto, UpdateProjectDto } from "../types";

// ── Read operations ──────────────────────────────────────────────────────────

/**
 * Returns a paginated list of projects for the given tenant.
 * Optionally filters by a search string matched against name, client, location.
 *
 * @param slug   - Tenant slug from JWT.
 * @param page   - 1-indexed page number.
 * @param limit  - Records per page (capped at 100).
 * @param search - Optional search term.
 */
export async function listProjects(
  slug: string,
  page: number = 1,
  limit: number = 20,
  search?: string
) {
  const safeLimit = Math.min(limit, 100);
  const offset = (page - 1) * safeLimit;
  const { projects } = getTenantTables(slug);

  const whereClause = search
    ? or(
        ilike(projects.name, `%${search}%`),
        ilike(projects.clientName, `%${search}%`),
        ilike(projects.location, `%${search}%`)
      )
    : undefined;

  const [rows, countResult] = await Promise.all([
    db
      .select({
        ...getTableColumns(projects),
        assignedPmName: tenantUsers.name,
      })
      .from(projects)
      .leftJoin(tenantUsers, eq(projects.assignedPmId, tenantUsers.id))
      .where(whereClause)
      .orderBy(desc(projects.createdAt))
      .limit(safeLimit)
      .offset(offset),

    db.select({ total: count() }).from(projects).where(whereClause),
  ]);

  return { projects: rows, total: Number(countResult[0].total) };
}

/**
 * Returns a single project by ID, with the assigned PM's name resolved.
 *
 * @param slug - Tenant slug from JWT.
 * @param id   - Project primary key.
 * @throws     AppError 404 if the project does not exist.
 */
export async function getProjectById(slug: string, id: string) {
  const { projects } = getTenantTables(slug);

  const [row] = await db
    .select({
      ...getTableColumns(projects),
      assignedPmName: tenantUsers.name,
    })
    .from(projects)
    .leftJoin(tenantUsers, eq(projects.assignedPmId, tenantUsers.id))
    .where(eq(projects.id, id))
    .limit(1);

  if (!row) {
    throw new AppError(404, "PROJECT_NOT_FOUND", `Project "${id}" not found.`);
  }

  return row;
}

// ── Write operations ─────────────────────────────────────────────────────────

/**
 * Creates a new project in the tenant's schema.
 *
 * @param slug - Tenant slug from JWT.
 * @param dto  - Validated project creation payload.
 * @returns    Newly created project with PM name resolved.
 */
export async function createProject(slug: string, dto: CreateProjectDto) {
  const { projects } = getTenantTables(slug);

  const [inserted] = await db
    .insert(projects)
    .values({
      name: dto.name.trim(),
      location: dto.location?.trim() ?? null,
      budget: dto.budget != null ? String(dto.budget) : null,
      handoverDate: dto.handoverDate ?? null,
      clientName: dto.clientName?.trim() ?? null,
      description: dto.description?.trim() ?? null,
      assignedPmId: dto.assignedPmId ?? null,
    })
    .returning({ id: projects.id });

  return getProjectById(slug, inserted.id);
}

/**
 * Updates mutable fields of an existing project.
 * Only fields present in the DTO are modified (partial update semantics).
 *
 * @param slug - Tenant slug from JWT.
 * @param id   - Project primary key.
 * @param dto  - Partial update payload.
 * @returns    Updated project with PM name resolved.
 * @throws     AppError 404 if the project does not exist.
 */
export async function updateProject(
  slug: string,
  id: string,
  dto: UpdateProjectDto
) {
  await getProjectById(slug, id); // throws 404 if missing

  const { projects } = getTenantTables(slug);

  await db
    .update(projects)
    .set({
      ...(dto.name !== undefined && { name: dto.name.trim() }),
      ...(dto.location !== undefined && {
        location: dto.location?.trim() ?? null,
      }),
      ...(dto.budget !== undefined && {
        budget: dto.budget != null ? String(dto.budget) : null,
      }),
      ...(dto.handoverDate !== undefined && {
        handoverDate: dto.handoverDate ?? null,
      }),
      ...(dto.clientName !== undefined && {
        clientName: dto.clientName?.trim() ?? null,
      }),
      ...(dto.description !== undefined && {
        description: dto.description?.trim() ?? null,
      }),
      ...(dto.assignedPmId !== undefined && {
        assignedPmId: dto.assignedPmId ?? null,
      }),
    })
    .where(eq(projects.id, id));

  return getProjectById(slug, id);
}

/**
 * Permanently deletes a project.
 *
 * @param slug - Tenant slug from JWT.
 * @param id   - Project primary key.
 * @throws     AppError 404 if the project does not exist.
 */
export async function deleteProject(slug: string, id: string): Promise<void> {
  await getProjectById(slug, id); // throws 404 if missing

  const { projects } = getTenantTables(slug);
  await db.delete(projects).where(eq(projects.id, id));
}
