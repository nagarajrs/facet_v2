/**
 * src/services/dashboardService.ts
 *
 * Aggregates data for the tenant dashboard summary in a single round-trip:
 *   - Task counts by status
 *   - Project list with progress (tasksDone / tasksTotal)
 *   - Employee headcount (total + active)
 *   - 5 most recently created tasks
 */

import { count, eq, and, desc, getTableColumns } from "drizzle-orm";
import { db } from "../config/database";
import { tenantUsers } from "../db/schema";
import { getTenantTables } from "../db/tenantSchema";

export async function getSummary(slug: string, tenantId: string) {
  const { projects, tasks } = getTenantTables(slug);

  const [taskStatusRows, projectRows, perProjectTaskRows, totalEmpRows, activeEmpRows, recentTaskRows] =
    await Promise.all([
      // Task counts grouped by status
      db
        .select({ status: tasks.status, total: count() })
        .from(tasks)
        .groupBy(tasks.status),

      // All projects (used for count + health list)
      db.select().from(projects),

      // Task counts grouped by project + status — projects.tasksDone/tasksTotal
      // are never written by task create/update/delete, so progress is computed
      // live here instead of trusting those stored (always-zero) columns.
      db
        .select({ projectId: tasks.projectId, status: tasks.status, total: count() })
        .from(tasks)
        .groupBy(tasks.projectId, tasks.status),

      // Total employees for this tenant
      db
        .select({ c: count() })
        .from(tenantUsers)
        .where(eq(tenantUsers.tenantId, tenantId)),

      // Active employees for this tenant
      db
        .select({ c: count() })
        .from(tenantUsers)
        .where(and(eq(tenantUsers.tenantId, tenantId), eq(tenantUsers.isActive, true))),

      // 5 most recently created tasks with their project name
      db
        .select({ ...getTableColumns(tasks), projectName: projects.name })
        .from(tasks)
        .leftJoin(projects, eq(tasks.projectId, projects.id))
        .orderBy(desc(tasks.createdAt))
        .limit(5),
    ]);

  const statusMap: Record<string, number> = {};
  for (const row of taskStatusRows) {
    statusMap[row.status] = Number(row.total);
  }

  const progressByProject = new Map<string, { done: number; total: number }>();
  for (const row of perProjectTaskRows) {
    const entry = progressByProject.get(row.projectId) ?? { done: 0, total: 0 };
    entry.total += Number(row.total);
    if (row.status === "DONE") entry.done += Number(row.total);
    progressByProject.set(row.projectId, entry);
  }

  return {
    totalProjects: projectRows.length,
    totalTasks: Object.values(statusMap).reduce((s, n) => s + n, 0),
    tasksTodo: statusMap["TODO"] ?? 0,
    tasksInProgress: statusMap["IN_PROGRESS"] ?? 0,
    tasksDone: statusMap["DONE"] ?? 0,
    tasksBlocked: statusMap["BLOCKED"] ?? 0,
    totalEmployees: Number(totalEmpRows[0]?.c ?? 0),
    activeEmployees: Number(activeEmpRows[0]?.c ?? 0),

    // Projects sorted by lowest completion first so at-risk ones appear at the top
    projectHealth: projectRows
      .map((p) => {
        const progress = progressByProject.get(p.id) ?? { done: 0, total: 0 };
        return {
          id: p.id,
          name: p.name,
          clientName: p.clientName,
          tasksDone: progress.done,
          tasksTotal: progress.total,
          handoverDate: p.handoverDate,
        };
      })
      .sort((a, b) => {
        const pA = a.tasksTotal > 0 ? a.tasksDone / a.tasksTotal : 0;
        const pB = b.tasksTotal > 0 ? b.tasksDone / b.tasksTotal : 0;
        return pA - pB;
      }),

    recentTasks: recentTaskRows.map((t) => ({
      id: t.id,
      projectId: t.projectId,
      projectName: t.projectName,
      title: t.title,
      status: t.status,
      priority: t.priority,
      dueDate: t.dueDate,
      createdAt: t.createdAt,
    })),
  };
}
