// ── Tenant branding ───────────────────────────────────────────────────────────

export interface TenantConfig {
  name: string;
  slug: string;
  logo: string | null;
  colorCode: string | null;
  domain: string;
}

// ── Auth ──────────────────────────────────────────────────────────────────────

/** Stored user record — cached in the tenant_user cookie after login. */
export interface TenantUser {
  id: string;
  name: string;
  email: string;
  isAdmin: boolean;
  /** FK to the roles table — null when no role is assigned. */
  roleId: string | null;
  /** Role name resolved at login — null when no role is assigned. */
  roleName: string | null;
}

export interface AuthState {
  token: string;
  user: TenantUser;
}

// ── RBAC helpers ──────────────────────────────────────────────────────────────

/** True if the user can add or edit employees (admin or HR Manager). */
export function canManageEmployees(user: TenantUser | null): boolean {
  if (!user) return false;
  return user.isAdmin || user.roleName === "HR Manager";
}

/** True if the user can create projects (admin only). */
export function canCreateProjects(user: TenantUser | null): boolean {
  return user?.isAdmin === true;
}

// ── Projects ──────────────────────────────────────────────────────────────────

export interface Project {
  id: string;
  name: string;
  location: string | null;
  budget: string | null;       // Drizzle returns numeric as string
  handoverDate: string | null; // ISO date "YYYY-MM-DD"
  clientName: string | null;
  description: string | null;
  assignedPmId: string | null;
  assignedPmName: string | null;
  tasksDone: number;
  tasksTotal: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectFormData {
  name: string;
  location: string;
  budget: string;
  handoverDate: string;
  clientName: string;
  description: string;
  assignedPmId: string;
  /** Folder template to apply on create; undefined/empty string = no template. */
  templateId?: string;
}

// ── Tasks ─────────────────────────────────────────────────────────────────────

export type TaskStatus = "TODO" | "IN_PROGRESS" | "DONE" | "BLOCKED";
export type TaskPriority = "LOW" | "MEDIUM" | "HIGH";

/** A task as returned by GET /api/tenant/tasks. */
export interface Task {
  id: string;
  projectId: string;
  projectName: string | null;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  assignedToId: string | null;
  assignedToName: string | null;
  dueDate: string | null;
  createdById: string;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Form state for the create/edit/copy task modal. */
export interface TaskFormData {
  projectId: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  assignedToId: string;
  dueDate: string;
}

/** True if the user can create, edit, or delete tasks (admin or Project Manager). */
export function canManageTasks(user: TenantUser | null): boolean {
  if (!user) return false;
  return user.isAdmin || user.roleName === "Project Manager";
}

// ── Employees ─────────────────────────────────────────────────────────────────

/** A tenant employee as returned by GET /api/tenant/employees. */
export interface Employee {
  id: string;
  name: string;
  email: string;
  isAdmin: boolean;
  isActive: boolean;
  roleId: string | null;
  roleName: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Form state for the create/edit employee modal. */
export interface EmployeeFormData {
  name: string;
  email: string;
  /** Required on create; empty string on edit means "keep current password". */
  password: string;
  roleId: string;
  isAdmin: boolean;
}

// ── Roles (for form dropdowns) ────────────────────────────────────────────────

export interface RoleOption {
  id: string;
  name: string;
}

// ── Users (for PM dropdown) ───────────────────────────────────────────────────

export interface TenantUserOption {
  id: string;
  name: string;
  email: string;
}

// ── Dashboard ─────────────────────────────────────────────────────────────────

export interface DashboardSummary {
  totalProjects: number;
  totalTasks: number;
  tasksTodo: number;
  tasksInProgress: number;
  tasksDone: number;
  tasksBlocked: number;
  totalEmployees: number;
  activeEmployees: number;
  projectHealth: {
    id: string;
    name: string;
    clientName: string | null;
    tasksDone: number;
    tasksTotal: number;
    handoverDate: string | null;
  }[];
  recentTasks: {
    id: string;
    projectId: string;
    projectName: string | null;
    title: string;
    status: TaskStatus;
    priority: TaskPriority;
    dueDate: string | null;
    createdAt: string;
  }[];
}

// ── Templates ─────────────────────────────────────────────────────────────────

export interface FolderNode {
  id: string;
  name: string;
  parentId: string | null;
  sortOrder: number;
  children: FolderNode[];
}

export interface Template {
  id: string;
  name: string;
  description: string | null;
  tenantId: string | null;
  createdAt: string;
}

export interface TemplateDetail extends Template {
  folderTree: FolderNode[];
}

// ── Documents ─────────────────────────────────────────────────────────────────

export type FileStatus = "UPLOADING" | "AVAILABLE" | "DELETING";

export interface ProjectFolder {
  id: string;
  projectId: string;
  name: string;
  parentId: string | null;
  s3Key: string;
  createdById: string;
  createdAt: string;
}

export interface ProjectFile {
  id: string;
  projectId: string;
  folderId: string | null;
  name: string;
  s3Key: string;
  mimeType: string | null;
  sizeBytes: number | null;
  status: FileStatus;
  uploadedById: string;
  uploadedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

// ── Project members ───────────────────────────────────────────────────────────

export interface ProjectMember {
  id: string;
  projectId: string;
  userId: string;
  userName: string;
  userEmail: string;
  canView: boolean;
  canUpload: boolean;
  canDownload: boolean;
  addedById: string;
  addedAt: string;
}

// ── API response envelope ─────────────────────────────────────────────────────

export interface ApiSuccess<T> {
  success: true;
  data: T;
  message: string;
}

export interface ApiError {
  success: false;
  error: { code: string; message: string };
}

export type ApiResponse<T> = ApiSuccess<T> | ApiError;

export interface PaginatedResponse<T> {
  projects: T[];
  total: number;
  page: number;
  limit: number;
}
