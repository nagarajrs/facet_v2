/**
 * src/services/healthService.ts
 *
 * Probes the database and returns a structured health report for every API
 * category exposed by the backend. Two DB probes are run in parallel:
 *
 *   publicProbe  — SELECT 1 on the public schema (used by auth/platform APIs)
 *   usersProbe   — COUNT(*) on tenant_users (used by tenant/project/task APIs)
 *
 * Each category inherits the latency of the probe it depends on.
 * Status thresholds: < 200 ms → up, 200–500 ms → degraded, > 500 ms or error → down.
 */

import { sql, count } from "drizzle-orm";
import { db } from "../config/database";
import { tenantUsers } from "../db/schema";

type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
type AuthLevel = "public" | "admin" | "tenant" | "tenant-admin" | "tenant-pm" | "tenant-hr";
type HealthStatus = "up" | "degraded" | "down";

export interface EndpointDef {
  method: HttpMethod;
  path: string;
  auth: AuthLevel;
  description: string;
}

export interface CategoryHealth {
  id: string;
  name: string;
  description: string;
  status: HealthStatus;
  latencyMs: number;
  endpoints: EndpointDef[];
}

export interface HealthReport {
  overall: HealthStatus;
  checkedAt: string;
  database: { status: HealthStatus; latencyMs: number };
  categories: CategoryHealth[];
}

// ── Internal helpers ──────────────────────────────────────────────────────────

function toStatus(latencyMs: number, error: boolean): HealthStatus {
  if (error) return "down";
  if (latencyMs > 500) return "down";
  if (latencyMs > 200) return "degraded";
  return "up";
}

async function probe(fn: () => Promise<unknown>): Promise<{ latencyMs: number; error: boolean }> {
  const start = Date.now();
  try {
    await fn();
    return { latencyMs: Date.now() - start, error: false };
  } catch {
    return { latencyMs: Date.now() - start, error: true };
  }
}

function makeCategory(
  opts: Omit<CategoryHealth, "status" | "latencyMs">,
  dbProbe: { latencyMs: number; error: boolean }
): CategoryHealth {
  return {
    ...opts,
    status: toStatus(dbProbe.latencyMs, dbProbe.error),
    latencyMs: dbProbe.latencyMs,
  };
}

// ── Static endpoint registry ──────────────────────────────────────────────────

const CATEGORIES: Omit<CategoryHealth, "status" | "latencyMs">[] = [
  {
    id: "auth",
    name: "Auth API",
    description: "Admin console authentication and session management",
    endpoints: [
      { method: "POST", path: "/api/auth/login",  auth: "public", description: "Admin sign-in" },
      { method: "POST", path: "/api/auth/logout", auth: "admin",  description: "End admin session" },
      { method: "GET",  path: "/api/auth/me",     auth: "admin",  description: "Current admin profile" },
    ],
  },
  {
    id: "platform",
    name: "Tenant Management API",
    description: "Tenant firm onboarding, account lifecycle, and branding",
    endpoints: [
      { method: "GET",    path: "/api/tenants",     auth: "admin", description: "List all tenants" },
      { method: "POST",   path: "/api/tenants",     auth: "admin", description: "Provision new tenant" },
      { method: "GET",    path: "/api/tenants/:id", auth: "admin", description: "Get tenant by ID" },
      { method: "PUT",    path: "/api/tenants/:id", auth: "admin", description: "Update tenant details" },
      { method: "DELETE", path: "/api/tenants/:id", auth: "admin", description: "Remove tenant" },
    ],
  },
  {
    id: "pricing",
    name: "Pricing API",
    description: "Subscription plan creation, pricing, and feature gating",
    endpoints: [
      { method: "GET",    path: "/api/pricing",     auth: "admin", description: "List pricing plans" },
      { method: "POST",   path: "/api/pricing",     auth: "admin", description: "Create plan" },
      { method: "PUT",    path: "/api/pricing/:id", auth: "admin", description: "Update plan" },
      { method: "DELETE", path: "/api/pricing/:id", auth: "admin", description: "Delete plan" },
    ],
  },
  {
    id: "roles",
    name: "Roles API",
    description: "Platform-wide role definitions assignable to tenant staff",
    endpoints: [
      { method: "GET",    path: "/api/roles",     auth: "admin", description: "List all roles" },
      { method: "POST",   path: "/api/roles",     auth: "admin", description: "Create custom role" },
      { method: "PUT",    path: "/api/roles/:id", auth: "admin", description: "Update role" },
      { method: "DELETE", path: "/api/roles/:id", auth: "admin", description: "Delete role" },
    ],
  },
  {
    id: "upload",
    name: "Upload API",
    description: "Logo and asset uploads to AWS S3",
    endpoints: [
      { method: "POST", path: "/api/upload/logo", auth: "admin", description: "Upload tenant logo to S3" },
    ],
  },
  {
    id: "tenant_auth",
    name: "Tenant Auth API",
    description: "Tenant portal sign-in and pre-login branding resolution",
    endpoints: [
      { method: "POST", path: "/api/tenant/auth/login",                   auth: "public", description: "Tenant user sign-in" },
      { method: "GET",  path: "/api/tenant/config/by-domain/:domain",     auth: "public", description: "Branding config by email domain" },
    ],
  },
  {
    id: "projects",
    name: "Projects API",
    description: "Per-tenant architectural project management and progress tracking",
    endpoints: [
      { method: "GET",    path: "/api/tenant/projects",     auth: "tenant",       description: "List projects" },
      { method: "POST",   path: "/api/tenant/projects",     auth: "tenant-admin", description: "Create project" },
      { method: "GET",    path: "/api/tenant/projects/:id", auth: "tenant",       description: "Get project" },
      { method: "PUT",    path: "/api/tenant/projects/:id", auth: "tenant",       description: "Update project" },
      { method: "DELETE", path: "/api/tenant/projects/:id", auth: "tenant",       description: "Delete project" },
    ],
  },
  {
    id: "tasks",
    name: "Tasks API",
    description: "Per-tenant task lifecycle — create, assign, copy, and track",
    endpoints: [
      { method: "GET",    path: "/api/tenant/tasks",     auth: "tenant",    description: "List tasks with filters" },
      { method: "POST",   path: "/api/tenant/tasks",     auth: "tenant-pm", description: "Create task" },
      { method: "PUT",    path: "/api/tenant/tasks/:id", auth: "tenant-pm", description: "Update task" },
      { method: "DELETE", path: "/api/tenant/tasks/:id", auth: "tenant-pm", description: "Delete task" },
    ],
  },
  {
    id: "employees",
    name: "Employees API",
    description: "Per-tenant employee profiles, role assignments, and status management",
    endpoints: [
      { method: "GET",   path: "/api/tenant/employees",              auth: "tenant",    description: "List employees" },
      { method: "POST",  path: "/api/tenant/employees",              auth: "tenant-hr", description: "Create employee account" },
      { method: "PUT",   path: "/api/tenant/employees/:id",          auth: "tenant-hr", description: "Update employee" },
      { method: "PATCH", path: "/api/tenant/employees/:id/status",   auth: "tenant-hr", description: "Activate / deactivate" },
    ],
  },
  {
    id: "dashboard",
    name: "Dashboard API",
    description: "Aggregated metrics for the tenant portal home screen",
    endpoints: [
      { method: "GET", path: "/api/tenant/dashboard/summary", auth: "tenant", description: "Project, task, and employee summary" },
    ],
  },
];

// Platform-level categories (depend on public schema probe)
const PLATFORM_IDS = new Set(["auth", "platform", "pricing", "roles", "upload"]);

// ── Public API ────────────────────────────────────────────────────────────────

export async function getHealth(): Promise<HealthReport> {
  const [publicProbe, usersProbe] = await Promise.all([
    probe(() => db.execute(sql`SELECT 1`)),
    probe(() => db.select({ c: count() }).from(tenantUsers)),
  ]);

  const categories = CATEGORIES.map((cat) =>
    makeCategory(cat, PLATFORM_IDS.has(cat.id) ? publicProbe : usersProbe)
  );

  const allUp      = categories.every((c) => c.status === "up");
  const anyUp      = categories.some((c) => c.status === "up");
  const overall: HealthStatus = allUp ? "up" : anyUp ? "degraded" : "down";

  return {
    overall,
    checkedAt: new Date().toISOString(),
    database: {
      status: toStatus(publicProbe.latencyMs, publicProbe.error),
      latencyMs: publicProbe.latencyMs,
    },
    categories,
  };
}
