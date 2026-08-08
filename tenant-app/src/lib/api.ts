/**
 * src/lib/api.ts
 *
 * HTTP client for the Archline backend API.
 * All requests are routed through this module so auth headers and
 * the base URL are applied consistently.
 */

import { getToken, clearAuth } from "./auth";
import type {
  ApiResponse, Employee, EmployeeFormData, RoleOption, Task, TaskFormData,
  DashboardSummary, Template, TemplateDetail, ProjectFolder, ProjectFile,
  ProjectFileVersion, ApprovalRequest, ApprovalStep, FileDetail,
  MagicLinkReviewData, DocumentTag, UserMembership,
  FolderPermissionMatrix, PermissionLevel, AuditLogEntry, ClientInvitation,
  TenantRole, CreateTenantRolePayload, UpdateTenantRolePayload,
} from "@/types";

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
    request<{ name: string; slug: string; logo: string | null; colorCode: string | null; domain: string | null }>(
      `/api/tenant/config/by-domain/${encodeURIComponent(domain)}`
    ),

  /**
   * Fetch branding config by workspace slug. Used once a by-domain lookup
   * fails for a free-mail-domain address and the user supplies their
   * workspace ID.
   */
  getConfigBySlug: (slug: string) =>
    request<{ name: string; slug: string; logo: string | null; colorCode: string | null; domain: string | null }>(
      `/api/tenant/config/by-slug/${encodeURIComponent(slug)}`
    ),
};

// ── Auth ──────────────────────────────────────────────────────────────────────

export const authApi = {
  login: (email: string, password: string, workspace?: string) =>
    request<{
      token: string;
      user: {
        id: string;
        name: string;
        email: string;
        isAdmin: boolean;
        mustChangePassword: boolean;
        roleId: string | null;
        roleName: string | null;
      };
      tenant: { name: string; slug: string; logo: string | null; colorCode: string | null };
    }>("/api/tenant/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password, ...(workspace ? { workspace } : {}) }),
    }),

  /** Sets a permanent password for an invited client on their first login. */
  completeFirstLogin: (newPassword: string) =>
    request<null>("/api/tenant/auth/complete-first-login", {
      method: "POST",
      body: JSON.stringify({ newPassword }),
    }),

  /**
   * Requests a password reset link. Always resolves with a generic success
   * message regardless of whether the email/workspace matched an account.
   */
  forgotPassword: (email: string, workspace?: string) =>
    request<null>("/api/tenant/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email, ...(workspace ? { workspace } : {}) }),
    }),

  /** Redeems a password reset token and sets a new password. */
  resetPassword: (token: string, newPassword: string) =>
    request<null>("/api/tenant/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ token, newPassword }),
    }),
};

// ── Users (active only — for PM dropdown) ────────────────────────────────────

export const usersApi = {
  list: () =>
    request<{ id: string; name: string; email: string }[]>("/api/tenant/users"),
};

// ── Roles (for employee form dropdown) ───────────────────────────────────────

export const rolesApi = {
  list: () => request<RoleOption[]>("/api/tenant/roles"),

  /** Full role rows (incl. isSystem/tenantId) for the Role Masters management page. */
  listManaged: () => request<TenantRole[]>("/api/tenant/roles/manage"),

  create: (data: CreateTenantRolePayload) =>
    request<TenantRole>("/api/tenant/roles", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  update: (id: string, data: UpdateTenantRolePayload) =>
    request<TenantRole>(`/api/tenant/roles/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  remove: (id: string) => request<null>(`/api/tenant/roles/${id}`, { method: "DELETE" }),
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
        assignedSaId: data.assignedSaId || undefined,
        assignedFmId: data.assignedFmId || undefined,
        consultantId: data.consultantId || undefined,
        consultantEmail: data.consultantEmail || undefined,
        clientEmail: data.clientEmail || undefined,
        clientMobile: data.clientMobile || undefined,
      }),
    }),

  update: (id: string, data: Partial<import("@/types").ProjectFormData>) =>
    request<import("@/types").Project>(`/api/tenant/projects/${id}`, {
      method: "PUT",
      body: JSON.stringify({
        ...(data.name !== undefined && { name: data.name }),
        ...(data.location !== undefined && { location: data.location || null }),
        ...(data.budget !== undefined && { budget: data.budget ? parseFloat(data.budget) : null }),
        ...(data.handoverDate !== undefined && { handoverDate: data.handoverDate || null }),
        ...(data.clientName !== undefined && { clientName: data.clientName || null }),
        ...(data.description !== undefined && { description: data.description || null }),
        ...(data.assignedPmId !== undefined && { assignedPmId: data.assignedPmId || null }),
        ...(data.assignedSaId !== undefined && { assignedSaId: data.assignedSaId || null }),
        ...(data.assignedFmId !== undefined && { assignedFmId: data.assignedFmId || null }),
        ...(data.consultantId !== undefined && { consultantId: data.consultantId || null }),
        ...(data.consultantEmail !== undefined && { consultantEmail: data.consultantEmail || null }),
        ...(data.clientEmail !== undefined && { clientEmail: data.clientEmail || null }),
        ...(data.clientMobile !== undefined && { clientMobile: data.clientMobile || null }),
      }),
    }),

  delete: (id: string) =>
    request<null>(`/api/tenant/projects/${id}`, { method: "DELETE" }),

  /** Replaces the set of users explicitly granted budget visibility. */
  setBudgetAccess: (id: string, viewerIds: string[]) =>
    request<import("@/types").Project>(`/api/tenant/projects/${id}/budget-access`, {
      method: "PATCH",
      body: JSON.stringify({ viewerIds }),
    }),
};

// ── Templates (tenant view) ───────────────────────────────────────────────────

export const templatesApi = {
  list: () => request<Template[]>("/api/tenant/templates"),
  getById: (id: string) => request<TemplateDetail>(`/api/tenant/templates/${id}`),
};

// ── Document tags ─────────────────────────────────────────────────────────────

export const tagsApi = {
  list: () => request<DocumentTag[]>("/api/tenant/tags"),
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

  createFolder: (
    projectId: string,
    name: string,
    parentId: string | null,
    tags?: string[],
    documentType?: "DESIGN" | "FINANCE" | null
  ) =>
    request<ProjectFolder>(`/api/tenant/projects/${projectId}/documents/folders`, {
      method: "POST",
      body: JSON.stringify({ name, parentId, tags, documentType }),
    }),

  deleteFolder: (projectId: string, folderId: string) =>
    request<null>(`/api/tenant/projects/${projectId}/documents/folders/${folderId}`, {
      method: "DELETE",
    }),

  getFiles: (projectId: string, folderId?: string) => {
    const qs = folderId ? `?folderId=${encodeURIComponent(folderId)}` : "";
    return request<ProjectFile[]>(`/api/tenant/projects/${projectId}/documents/files${qs}`);
  },

  checkExistingFile: (projectId: string, fileName: string, folderId?: string | null) => {
    const qs = new URLSearchParams({ fileName });
    if (folderId) qs.set("folderId", folderId);
    return request<{ exists: boolean; fileId?: string; fileName?: string }>(
      `/api/tenant/projects/${projectId}/documents/files/check?${qs}`
    );
  },

  getFileDetail: (projectId: string, fileId: string) =>
    request<FileDetail>(`/api/tenant/projects/${projectId}/documents/files/${fileId}`),

  /** Upload URL for a brand new file (creates version 1). */
  requestUpload: (
    projectId: string,
    folderId: string | null,
    fileName: string,
    mimeType: string,
    tags?: string[],
    documentType?: "DESIGN" | "FINANCE" | null
  ) =>
    request<{ fileId: string; versionId: string; s3Key: string; uploadUrl: string }>(
      `/api/tenant/projects/${projectId}/documents/files/upload`,
      {
        method: "POST",
        body: JSON.stringify({ folderId, fileName, mimeType, tags, documentType }),
      }
    ),

  /** Confirms that the S3 PUT for version 1 completed. */
  confirmUpload: (projectId: string, fileId: string, versionId: string, sizeBytes: number) =>
    request<{ file: ProjectFile; version: ProjectFileVersion }>(
      `/api/tenant/projects/${projectId}/documents/files/${fileId}/confirm`,
      {
        method: "POST",
        body: JSON.stringify({ versionId, sizeBytes }),
      }
    ),

  /** Upload URL for a new version of an existing file. */
  requestNewVersionUpload: (projectId: string, fileId: string, mimeType: string) =>
    request<{ versionId: string; versionNumber: number; s3Key: string; uploadUrl: string }>(
      `/api/tenant/projects/${projectId}/documents/files/${fileId}/new-version-url`,
      { method: "POST", body: JSON.stringify({ mimeType }) }
    ),

  confirmNewVersionUpload: (projectId: string, fileId: string, versionId: string, sizeBytes: number) =>
    request<{ file: ProjectFile; version: ProjectFileVersion }>(
      `/api/tenant/projects/${projectId}/documents/files/${fileId}/confirm-new-version`,
      { method: "POST", body: JSON.stringify({ versionId, sizeBytes }) }
    ),

  /** Restores an older version by copying its S3 object to a new key. */
  restoreVersion: (projectId: string, fileId: string, versionId: string) =>
    request<{ file: ProjectFile; version: ProjectFileVersion; restoredFromVersion: number }>(
      `/api/tenant/projects/${projectId}/documents/files/${fileId}/restore-version`,
      { method: "POST", body: JSON.stringify({ versionId }) }
    ),

  getViewUrl: (projectId: string, fileId: string) =>
    request<{ viewUrl: string; expiresIn: number }>(
      `/api/tenant/projects/${projectId}/documents/files/${fileId}/view`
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

// ── Approval workflow ─────────────────────────────────────────────────────────

const fileBase = (projectId: string, fileId: string) =>
  `/api/tenant/projects/${projectId}/documents/files/${fileId}`;

export const approvalApi = {
  requestApproval: (projectId: string, fileId: string) =>
    request<null>(`${fileBase(projectId, fileId)}/request-approval`, { method: "POST" }),

  respond: (projectId: string, fileId: string, decision: "APPROVE" | "REJECT", comment: string) =>
    request<null>(`${fileBase(projectId, fileId)}/respond`, {
      method: "POST",
      body: JSON.stringify({ decision, comment }),
    }),

  cancel: (projectId: string, fileId: string) =>
    request<null>(`${fileBase(projectId, fileId)}/cancel-approval`, { method: "POST" }),

  shareWithConsultant: (projectId: string, fileId: string) =>
    request<null>(`${fileBase(projectId, fileId)}/share-consultant`, { method: "POST" }),

  shareWithClient: (projectId: string, fileId: string) =>
    request<null>(`${fileBase(projectId, fileId)}/share-client`, { method: "POST" }),

  resendLink: (projectId: string, fileId: string) =>
    request<null>(`${fileBase(projectId, fileId)}/resend-link`, { method: "POST" }),

  getApprovalState: (projectId: string, fileId: string, versionId: string) => {
    const qs = new URLSearchParams({ versionId });
    return request<{ requests: ApprovalRequest[]; steps: Record<string, ApprovalStep[]> }>(
      `${fileBase(projectId, fileId)}/approval-state?${qs}`
    );
  },
};

// ── Magic link review (public — no auth required) ─────────────────────────────

export const reviewApi = {
  get: (token: string) =>
    request<MagicLinkReviewData>(`/api/public/review/${token}`),

  submit: (token: string, decision: "APPROVE" | "REJECT", comment?: string) =>
    request<null>(`/api/public/review/${token}`, {
      method: "POST",
      body: JSON.stringify({ decision, comment }),
    }),
};

// ── Project members (role-based) ─────────────────────────────────────────────

export const membersApi = {
  /** Returns members grouped by user, each with their list of project roles. */
  list: (projectId: string) =>
    request<UserMembership[]>(`/api/tenant/projects/${projectId}/members`),

  /** Assigns a role to a user on the project. */
  add: (projectId: string, userId: string, roleId: string) =>
    request<UserMembership>(`/api/tenant/projects/${projectId}/members`, {
      method: "POST",
      body: JSON.stringify({ userId, roleId }),
    }),

  /** Removes one role assignment (project_members row). */
  remove: (projectId: string, memberId: string) =>
    request<null>(`/api/tenant/projects/${projectId}/members/${memberId}`, {
      method: "DELETE",
    }),

  /** Removes all non-client role assignments for a user. */
  removeAll: (projectId: string, userId: string) =>
    request<null>(`/api/tenant/projects/${projectId}/members/users/${userId}/all`, {
      method: "DELETE",
    }),
};

// ── Folder & file permissions ─────────────────────────────────────────────────

const folderPermBase = (projectId: string, folderId: string) =>
  `/api/tenant/projects/${projectId}/documents/folders/${folderId}`;

export const permissionsApi = {
  /** Full permission matrix for a folder (all roles + raw + resolved). */
  getFolderMatrix: (projectId: string, folderId: string) =>
    request<FolderPermissionMatrix>(`${folderPermBase(projectId, folderId)}/permissions`),

  /** Set permission for one role on a folder. */
  setFolderPermission: (projectId: string, folderId: string, roleId: string, permission: PermissionLevel) =>
    request<null>(`${folderPermBase(projectId, folderId)}/permissions`, {
      method: "POST",
      body: JSON.stringify({ roleId, permission }),
    }),

  /** Push a permission down to all child folders. */
  pushDown: (projectId: string, folderId: string, roleId: string, permission: PermissionLevel, excludeFolderIds?: string[]) =>
    request<null>(`${folderPermBase(projectId, folderId)}/push-down`, {
      method: "POST",
      body: JSON.stringify({ roleId, permission, excludeFolderIds }),
    }),

  /** Toggle the stopInheritance flag on a folder. */
  toggleInheritance: (projectId: string, folderId: string, stopInheritance: boolean) =>
    request<null>(`${folderPermBase(projectId, folderId)}/inheritance`, {
      method: "PATCH",
      body: JSON.stringify({ stopInheritance }),
    }),

  /** Set permission for one role on a file. */
  setFilePermission: (projectId: string, fileId: string, roleId: string, permission: PermissionLevel) =>
    request<null>(`/api/tenant/projects/${projectId}/documents/files/${fileId}/permissions`, {
      method: "POST",
      body: JSON.stringify({ roleId, permission }),
    }),
};

// ── Permission audit log ──────────────────────────────────────────────────────

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

export const auditApi = {
  query: (projectId: string, params: {
    entityId?: string;
    entityType?: "FOLDER" | "FILE";
    changeType?: string;
    fromDate?: string;
    toDate?: string;
    limit?: number;
    offset?: number;
  } = {}) => {
    const qs = new URLSearchParams();
    if (params.entityId) qs.set("entityId", params.entityId);
    if (params.entityType) qs.set("entityType", params.entityType);
    if (params.changeType) qs.set("changeType", params.changeType);
    if (params.fromDate) qs.set("fromDate", params.fromDate);
    if (params.toDate) qs.set("toDate", params.toDate);
    if (params.limit) qs.set("limit", String(params.limit));
    if (params.offset) qs.set("offset", String(params.offset));
    return request<AuditLogEntry[]>(
      `/api/tenant/projects/${projectId}/audit${qs.toString() ? `?${qs}` : ""}`
    );
  },

  /** Returns a URL to open directly for browser-triggered CSV download. */
  csvUrl: (projectId: string, params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params);
    return `${API_BASE_URL}/api/tenant/projects/${projectId}/audit/export/csv${qs.toString() ? `?${qs}` : ""}`;
  },

  /** Returns a URL to open directly for browser-triggered PDF download. */
  pdfUrl: (projectId: string, params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params);
    return `${API_BASE_URL}/api/tenant/projects/${projectId}/audit/export/pdf${qs.toString() ? `?${qs}` : ""}`;
  },
};

// ── Client invitations ────────────────────────────────────────────────────────

export const clientsApi = {
  list: (projectId: string) =>
    request<ClientInvitation[]>(`/api/tenant/projects/${projectId}/clients`),

  invite: (projectId: string, email: string, name: string, expiresInHours?: number) =>
    request<ClientInvitation>(`/api/tenant/projects/${projectId}/clients/invite`, {
      method: "POST",
      body: JSON.stringify({ email, name, ...(expiresInHours !== undefined && { expiresInHours }) }),
    }),

  revoke: (projectId: string, invitationId: string) =>
    request<null>(`/api/tenant/projects/${projectId}/clients/${invitationId}`, {
      method: "DELETE",
    }),
};
