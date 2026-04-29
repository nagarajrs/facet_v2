/**
 * src/services/taskService.ts
 *
 * Business logic for task management in per-tenant schemas.
 *
 * Each operation receives the tenant slug from the JWT and calls
 * getTenantTables(slug) to scope all queries to that tenant's schema.
 *
 * User name resolution (assignedToName, createdByName) is done via a
 * single batched inArray query instead of a double self-join, which avoids
 * relying on drizzle-orm's alias() across a cross-schema context.
 */

import { eq, ilike, or, and, count, desc, getTableColumns, inArray } from "drizzle-orm";
import { db } from "../config/database";
import { tenantUsers } from "../db/schema";
import { getTenantTables } from "../db/tenantSchema";
import { AppError } from "../middleware/errorHandler";
import { CreateTaskDto, UpdateTaskDto } from "../types";

// ── Private helpers ───────────────────────────────────────────────────────────

/**
 * Fetches names for a set of user IDs in a single query.
 * Filters out nulls and deduplicates before hitting the DB.
 */
async function resolveUserNames(ids: (string | null)[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((id): id is string => id !== null))];
  if (unique.length === 0) return new Map();
  const rows = await db
    .select({ id: tenantUsers.id, name: tenantUsers.name })
    .from(tenantUsers)
    .where(inArray(tenantUsers.id, unique));
  return new Map(rows.map((r) => [r.id, r.name]));
}

/**
 * Fetches a single task with resolved project name, assignee name, and
 * creator name. Throws 404 if the task does not exist.
 */
async function fetchTask(slug: string, id: string) {
  const { projects, tasks } = getTenantTables(slug);

  const [row] = await db
    .select({
      ...getTableColumns(tasks),
      projectName: projects.name,
    })
    .from(tasks)
    .leftJoin(projects, eq(tasks.projectId, projects.id))
    .where(eq(tasks.id, id))
    .limit(1);

  if (!row) {
    throw new AppError(404, "TASK_NOT_FOUND", `Task "${id}" not found.`);
  }

  const names = await resolveUserNames([row.assignedToId, row.createdById]);

  return {
    ...row,
    assignedToName: row.assignedToId ? (names.get(row.assignedToId) ?? null) : null,
    createdByName: names.get(row.createdById) ?? null,
  };
}

// ── Read operations ───────────────────────────────────────────────────────────

/**
 * Returns a paginated list of tasks for the given tenant.
 * Optional filters: projectId, status, priority, search, assignedToId,
 * pmId (projects.assignedPmId), and clientName (projects.clientName).
 */
export async function listTasks(
  slug: string,
  opts: {
    projectId?: string;
    status?: string;
    priority?: string;
    search?: string;
    /** Filter by task assignee (tasks.assignedToId) */
    assignedToId?: string;
    /** Filter by the project's assigned PM (projects.assignedPmId) */
    pmId?: string;
    /** Filter by the project's client name (projects.clientName, exact match) */
    clientName?: string;
    page?: number;
    limit?: number;
  } = {}
) {
  const safeLimit = Math.min(opts.limit ?? 20, 100);
  const offset = ((opts.page ?? 1) - 1) * safeLimit;

  const { projects, tasks } = getTenantTables(slug);

  const whereClause = and(
    opts.projectId ? eq(tasks.projectId, opts.projectId) : undefined,
    opts.status ? eq(tasks.status, opts.status) : undefined,
    opts.priority ? eq(tasks.priority, opts.priority) : undefined,
    opts.assignedToId ? eq(tasks.assignedToId, opts.assignedToId) : undefined,
    opts.pmId ? eq(projects.assignedPmId, opts.pmId) : undefined,
    opts.clientName ? eq(projects.clientName, opts.clientName) : undefined,
    opts.search
      ? or(
          ilike(tasks.title, `%${opts.search}%`),
          ilike(tasks.description, `%${opts.search}%`)
        )
      : undefined
  );

  const [rows, countResult] = await Promise.all([
    db
      .select({
        ...getTableColumns(tasks),
        projectName: projects.name,
      })
      .from(tasks)
      .leftJoin(projects, eq(tasks.projectId, projects.id))
      .where(whereClause)
      .orderBy(desc(tasks.createdAt))
      .limit(safeLimit)
      .offset(offset),

    // Count joins projects so pmId/clientName filters work correctly.
    db
      .select({ total: count() })
      .from(tasks)
      .leftJoin(projects, eq(tasks.projectId, projects.id))
      .where(whereClause),
  ]);

  // Resolve all assignee and creator names in one batched query.
  const allUserIds = rows.flatMap((r) => [r.assignedToId, r.createdById]);
  const names = await resolveUserNames(allUserIds);

  return {
    tasks: rows.map((r) => ({
      ...r,
      assignedToName: r.assignedToId ? (names.get(r.assignedToId) ?? null) : null,
      createdByName: names.get(r.createdById) ?? null,
    })),
    total: Number(countResult[0].total),
    page: opts.page ?? 1,
    limit: safeLimit,
  };
}

export async function getTaskById(slug: string, id: string) {
  return fetchTask(slug, id);
}

// ── Write operations ──────────────────────────────────────────────────────────

/**
 * Creates a new task in the tenant's schema.
 * Verifies the target project exists before inserting.
 */
export async function createTask(
  slug: string,
  dto: CreateTaskDto,
  currentUserId: string
) {
  const { projects, tasks } = getTenantTables(slug);

  const [proj] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.id, dto.projectId))
    .limit(1);

  if (!proj) {
    throw new AppError(404, "PROJECT_NOT_FOUND", `Project "${dto.projectId}" not found.`);
  }

  const [inserted] = await db
    .insert(tasks)
    .values({
      projectId: dto.projectId,
      title: dto.title.trim(),
      description: dto.description?.trim() ?? null,
      status: dto.status ?? "TODO",
      priority: dto.priority ?? "MEDIUM",
      assignedToId: dto.assignedToId ?? null,
      dueDate: dto.dueDate ?? null,
      createdById: currentUserId,
    })
    .returning({ id: tasks.id });

  return fetchTask(slug, inserted.id);
}

/**
 * Updates mutable fields of an existing task.
 * Only fields present in the DTO are modified (partial update semantics).
 */
export async function updateTask(
  slug: string,
  id: string,
  dto: UpdateTaskDto
) {
  await fetchTask(slug, id); // throws 404 if missing

  const { tasks } = getTenantTables(slug);

  await db
    .update(tasks)
    .set({
      ...(dto.projectId !== undefined && { projectId: dto.projectId }),
      ...(dto.title !== undefined && { title: dto.title.trim() }),
      ...(dto.description !== undefined && {
        description: dto.description?.trim() ?? null,
      }),
      ...(dto.status !== undefined && { status: dto.status }),
      ...(dto.priority !== undefined && { priority: dto.priority }),
      ...(dto.assignedToId !== undefined && {
        assignedToId: dto.assignedToId ?? null,
      }),
      ...(dto.dueDate !== undefined && { dueDate: dto.dueDate ?? null }),
    })
    .where(eq(tasks.id, id));

  return fetchTask(slug, id);
}

/**
 * Permanently deletes a task.
 */
export async function deleteTask(slug: string, id: string): Promise<void> {
  await fetchTask(slug, id); // throws 404 if missing

  const { tasks } = getTenantTables(slug);
  await db.delete(tasks).where(eq(tasks.id, id));
}
