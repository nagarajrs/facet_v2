/**
 * src/lib/api.ts
 *
 * HTTP client for the Facet backend API.
 * All requests are routed through this module so auth headers and
 * the base URL are applied consistently.
 */

import { getToken, clearAuth } from "./auth";
import type { ApiResponse, Employee, EmployeeFormData, RoleOption, Task, TaskFormData, DashboardSummary, Template, TemplateDetail, ProjectFolder, ProjectFile, ProjectMember } from "@/types";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

/**
 * Low-level fetch wrapper.
 * Injects the Authorization header when a token is present.
 * Redirects to /login on 401 only when a token existed (session expiry),
 * not when credentials are wrong — avoids a reload loop on the login page.
 */
async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<ApiResponse<T>> {
  const token = getToken();

  const headers: HeadersInit = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });

  if (res.status === 401 && token) {
    clearAuth();
    if (typeof window !== "undefined") {
      window.location.href = "/login";
    }
  }

  return res.json() as Promise<ApiResponse<T>>;
}

// ── Tenant config (public) ───────────────────────────────────────────────────

export const tenantApi = {
  /**
   * Fetch branding config by the domain part of the user's email.
   * Called on email field blur so the login page can apply tenant colours
   * before the user submits credentials.
   */
  getConfigByDomain: (domain: string) =>
    request<{ name: string; slug: string; logo: string | null; colorCode: string | null; domain: string }>(
      `/api/tenant/config/by-domain/${encodeURIComponent(domain)}`
    ),
};

// ── Auth ──────────────────────────────────────────────────────────────────────

export const authApi = {
  /**
   * Authenticate with email + password only.
   * The backend derives the tenant from the email domain automatically.
   * Returns the JWT, user record (with role), and tenant branding.
   */
  login: (email: string, password: string) =>
    request<{
      token: string;
      user: {
        id: string;
        name: string;
        email: string;
        isAdmin: boolean;
        roleId: string | null;
        roleName: string | null;
      };
      tenant: { name: string; slug: string; logo: string | null; colorCode: string | null };
    }>(
      "/api/tenant/auth/login",
      {
        method: "POST",
        body: JSON.stringify({ email, password }),
      }
    ),
};

// ── Users (active only — for PM dropdown) ────────────────────────────────────

export const usersApi = {
  list: () =>
    request<{ id: string; name: string; email: string }[]>("/api/tenant/users"),
};

// ── Roles (for employee form dropdown) ───────────────────────────────────────

export const rolesApi = {
  list: () => request<RoleOption[]>("/api/tenant/roles"),
};

// ── Employees ─────────────────────────────────────────────────────────────────

export const employeesApi = {
  /**
   * List all employees (active and inactive) in the authenticated tenant.
   * Used by the Employee Masters management page.
   */
  list: () => request<Employee[]>("/api/tenant/employees"),

  /**
   * Create a new employee account.
   * Requires admin or HR Manager role — backend returns 403 otherwise.
   */
  create: (data: EmployeeFormData) =>
    request<Employee>("/api/tenant/employees", {
      method: "POST",
      body: JSON.stringify({
        name: data.name,
        email: data.email,
        password: data.password,
        roleId: data.roleId || null,
        isAdmin: data.isAdmin,
      }),
    }),

  /**
   * Update an existing employee's details.
   * Password is only changed when a non-empty string is provided.
   */
  update: (id: string, data: Partial<EmployeeFormData>) =>
    request<Employee>(`/api/tenant/employees/${id}`, {
      method: "PUT",
      body: JSON.stringify({
        ...(data.name !== undefined && { name: data.name }),
        ...(data.email !== undefined && { email: data.email }),
        // Send password only when the user typed something
        ...(data.password && { password: data.password }),
        ...(data.roleId !== undefined && { roleId: data.roleId || null }),
        ...(data.isAdmin !== undefined && { isAdmin: data.isAdmin }),
      }),
    }),

  /**
   * Toggle an employee's active/inactive status.
   * A user cannot deactivate their own account.
   */
  toggleStatus: (id: string, isActive: boolean) =>
    request<Employee>(`/api/tenant/employees/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ isActive }),
    }),
};

// ── Tasks ─────────────────────────────────────────────────────────────────────

export const tasksApi = {
  list: (
    params: {
      projectId?: string;
      status?: string;
      priority?: string;
      search?: string;
      assignedToId?: string;
      pmId?: string;
      clientName?: string;
      page?: number;
      limit?: number;
    } = {}
  ) => {
    const qs = new URLSearchParams();
    if (params.projectId) qs.set("projectId", params.projectId);
    if (params.status) qs.set("status", params.status);
    if (params.priority) qs.set("priority", params.priority);
    if (params.search) qs.set("search", params.search);
    if (params.assignedToId) qs.set("assignedToId", params.assignedToId);
    if (params.pmId) qs.set("pmId", params.pmId);
    if (params.clientName) qs.set("clientName", params.clientName);
    if (params.page) qs.set("page", String(params.page));
    if (params.limit) qs.set("limit", String(params.limit));
    const query = qs.toString();
    return request<{ tasks: Task[]; total: number; page: number; limit: number }>(
      `/api/tenant/tasks${query ? `?${query}` : ""}`
    );
  },

  create: (data: TaskFormData) =>
    request<Task>("/api/tenant/tasks", {
      method: "POST",
      body: JSON.stringify({
        projectId: data.projectId,
        title: data.title,
        description: data.description || undefined,
        status: data.status,
        priority: data.priority,
        assignedToId: data.assignedToId || null,
        dueDate: data.dueDate || null,
      }),
    }),

  update: (id: string, data: Partial<TaskFormData>) =>
    request<Task>(`/api/tenant/tasks/${id}`, {
      method: "PUT",
      body: JSON.stringify({
        ...(data.projectId !== undefined && { projectId: data.projectId }),
        ...(data.title !== undefined && { title: data.title }),
        ...(data.description !== undefined && { description: data.description || null }),
        ...(data.status !== undefined && { status: data.status }),
        ...(data.priority !== undefined && { priority: data.priority }),
        ...(data.assignedToId !== undefined && { assignedToId: data.assignedToId || null }),
        ...(data.dueDate !== undefined && { dueDate: data.dueDate || null }),
      }),
    }),

  delete: (id: string) =>
    request<null>(`/api/tenant/tasks/${id}`, { method: "DELETE" }),
};

// ── Dashboard ─────────────────────────────────────────────────────────────────

export const dashboardApi = {
  getSummary: () =>
    request<DashboardSummary>("/api/tenant/dashboard/summary"),
};

// ── Projects ──────────────────────────────────────────────────────────────────

export const projectsApi = {
  list: (params: { page?: number; limit?: number; search?: string } = {}) => {
    const qs = new URLSearchParams();
    if (params.page) qs.set("page", String(params.page));
    if (params.limit) qs.set("limit", String(params.limit));
    if (params.search) qs.set("search", params.search);
    const query = qs.toString();
    return request<{
      projects: import("@/types").Project[];
      total: number;
      page: number;
      limit: number;
    }>(`/api/tenant/projects${query ? `?${query}` : ""}`);
  },

  getById: (id: string) =>
    request<import("@/types").Project>(`/api/tenant/projects/${id}`),

  create: (data: import("@/types").ProjectFormData) =>
    request<import("@/types").Project>("/api/tenant/projects", {
      method: "POST",
      body: JSON.stringify({
        name: data.name,
        location: data.location || undefined,
        budget: data.budget ? parseFloat(data.budget) : undefined,
        handoverDate: data.handoverDate || undefined,
        clientName: data.clientName || undefined,
        description: data.description || undefined,
        assignedPmId: data.assignedPmId || undefined,
      }),
    }),

  update: (id: string, data: Partial<import("@/types").ProjectFormData>) =>
    request<import("@/types").Project>(`/api/tenant/projects/${id}`, {
      method: "PUT",
      body: JSON.stringify({
        ...(data.name !== undefined && { name: data.name }),
        ...(data.location !== undefined && { location: data.location || null }),
        ...(data.budget !== undefined && {
          budget: data.budget ? parseFloat(data.budget) : null,
        }),
        ...(data.handoverDate !== undefined && {
          handoverDate: data.handoverDate || null,
        }),
        ...(data.clientName !== undefined && { clientName: data.clientName || null }),
        ...(data.description !== undefined && { description: data.description || null }),
        ...(data.assignedPmId !== undefined && {
          assignedPmId: data.assignedPmId || null,
        }),
      }),
    }),

  delete: (id: string) =>
    request<null>(`/api/tenant/projects/${id}`, { method: "DELETE" }),
};

// ── Templates (tenant view) ───────────────────────────────────────────────────

export const templatesApi = {
  list: () => request<Template[]>("/api/tenant/templates"),
  getById: (id: string) => request<TemplateDetail>(`/api/tenant/templates/${id}`),
};

// ── Documents ─────────────────────────────────────────────────────────────────

export const documentsApi = {
  applyTemplate: (projectId: string, templateId: string) =>
    request<null>(`/api/tenant/projects/${projectId}/documents/apply-template`, {
      method: "POST",
      body: JSON.stringify({ templateId }),
    }),

  getFolders: (projectId: string) =>
    request<ProjectFolder[]>(`/api/tenant/projects/${projectId}/documents/folders`),

  createFolder: (projectId: string, name: string, parentId: string | null) =>
    request<ProjectFolder>(`/api/tenant/projects/${projectId}/documents/folders`, {
      method: "POST",
      body: JSON.stringify({ name, parentId }),
    }),

  deleteFolder: (projectId: string, folderId: string) =>
    request<null>(`/api/tenant/projects/${projectId}/documents/folders/${folderId}`, {
      method: "DELETE",
    }),

  getFiles: (projectId: string, folderId?: string) => {
    const qs = folderId ? `?folderId=${encodeURIComponent(folderId)}` : "";
    return request<ProjectFile[]>(`/api/tenant/projects/${projectId}/documents/files${qs}`);
  },

  requestUpload: (projectId: string, folderId: string | null, fileName: string, mimeType: string) =>
    request<{ fileId: string; s3Key: string; uploadUrl: string }>(
      `/api/tenant/projects/${projectId}/documents/files/upload`,
      {
        method: "POST",
        body: JSON.stringify({ folderId, fileName, mimeType }),
      }
    ),

  confirmUpload: (projectId: string, fileId: string, sizeBytes: number) =>
    request<ProjectFile>(
      `/api/tenant/projects/${projectId}/documents/files/${fileId}/confirm`,
      {
        method: "POST",
        body: JSON.stringify({ sizeBytes }),
      }
    ),

  getDownloadUrl: (projectId: string, fileId: string) =>
    request<{ downloadUrl: string; expiresIn: number }>(
      `/api/tenant/projects/${projectId}/documents/files/${fileId}/download`
    ),

  deleteFile: (projectId: string, fileId: string) =>
    request<null>(`/api/tenant/projects/${projectId}/documents/files/${fileId}`, {
      method: "DELETE",
    }),
};

// ── Project members ───────────────────────────────────────────────────────────

export const membersApi = {
  list: (projectId: string) =>
    request<ProjectMember[]>(`/api/tenant/projects/${projectId}/members`),

  add: (projectId: string, userId: string, canView: boolean, canUpload: boolean, canDownload: boolean) =>
    request<ProjectMember>(`/api/tenant/projects/${projectId}/members`, {
      method: "POST",
      body: JSON.stringify({ userId, canView, canUpload, canDownload }),
    }),

  update: (projectId: string, memberId: string, canView: boolean, canUpload: boolean, canDownload: boolean) =>
    request<ProjectMember>(`/api/tenant/projects/${projectId}/members/${memberId}`, {
      method: "PUT",
      body: JSON.stringify({ canView, canUpload, canDownload }),
    }),

  remove: (projectId: string, memberId: string) =>
    request<null>(`/api/tenant/projects/${projectId}/members/${memberId}`, {
      method: "DELETE",
    }),
};
