// ── Tenant branding ───────────────────────────────────────────────────────────

export interface TenantConfig {
  name: string;
  slug: string;
  logo: string | null;
  colorCode: string | null;
  // Null for tenants on a shared free-mail provider (see isFreeMailDomain) —
  // those tenants are resolved by workspace slug instead.
  domain: string | null;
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
  /** True for invited clients who must set a permanent password on first login. */
  mustChangePassword?: boolean;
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

/** True if the user can manage document permissions and invite clients (admin or PM). */
export function canManagePermissions(user: TenantUser | null): boolean {
  if (!user) return false;
  return user.isAdmin || user.roleName === "Project Manager";
}

/** True if the user can manage this specific project's budget viewer list (admin or its own PM). */
export function canManageBudgetAccess(user: TenantUser | null, project: Project): boolean {
  if (!user) return false;
  return user.isAdmin || user.id === project.assignedPmId;
}

// ── Projects ──────────────────────────────────────────────────────────────────

export interface Project {
  id: string;
  name: string;
  location: string | null;
  /** Drizzle returns numeric as string; null when the caller lacks budget access (see canViewBudget). */
  budget: string | null;
  handoverDate: string | null; // ISO date "YYYY-MM-DD"
  clientName: string | null;
  description: string | null;
  assignedPmId: string | null;
  assignedPmName: string | null;
  assignedSaId: string | null;
  assignedFmId: string | null;
  consultantId: string | null;
  consultantEmail: string | null;
  clientEmail: string | null;
  clientMobile: string | null;
  /** User IDs explicitly granted budget visibility by the PM, beyond the PM/admin default. */
  budgetViewerIds: string[];
  /** True if the current caller may see `budget` (admin, the assigned PM, or a granted viewer). */
  canViewBudget: boolean;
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
  assignedSaId: string;
  assignedFmId: string;
  consultantId: string;
  consultantEmail: string;
  clientEmail: string;
  clientMobile: string;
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

/** A role as returned by GET /api/tenant/roles/manage (Role Masters page). */
export interface TenantRole {
  id: string;
  tenantId: string | null;
  name: string;
  description: string | null;
  /** True for platform system roles — cannot be edited or deleted from the tenant portal. */
  isSystem: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateTenantRolePayload {
  name: string;
  description?: string;
}

export interface UpdateTenantRolePayload {
  name?: string;
  description?: string;
}

/** True if the user can create/edit/delete this tenant's own custom roles (admin only). */
export function canManageRoles(user: TenantUser | null): boolean {
  return user?.isAdmin === true;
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

export type DocumentType = "DESIGN" | "FINANCE";
export type UploadStatus = "UPLOADING" | "AVAILABLE";
export type WorkflowStatus =
  | "DRAFT"
  | "PENDING_PM"
  | "PENDING_SA"
  | "PENDING_FM"
  | "AWAITING_PM_ACTION"
  | "PENDING_CONSULTANT"
  | "CONSULTANT_APPROVED"
  | "PENDING_CLIENT"
  | "APPROVED"
  | "REJECTED";
export type ApprovalStage = "PM" | "SA" | "FM" | "CONSULTANT" | "CLIENT";
export type StepStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
export type ApprovalRequestStatus = "ACTIVE" | "CANCELLED" | "COMPLETED" | "REJECTED";

export interface DocumentTag {
  id: string;
  name: string;
}

export interface ProjectFolder {
  id: string;
  projectId: string;
  name: string;
  parentId: string | null;
  s3Key: string;
  tags: string[];
  documentType: DocumentType | null;
  createdById: string;
  createdAt: string;
  /** Resolved effective permission for the current user on this folder (never NOT_SET). */
  myPermission: "NONE" | "VIEWER" | "FULL";
}

/** File container — no direct S3 data; bytes live in a ProjectFileVersion. */
export interface ProjectFile {
  id: string;
  projectId: string;
  folderId: string | null;
  name: string;
  documentType: DocumentType | null;
  tags: string[];
  currentVersionId: string | null;
  createdById: string;
  createdAt: string;
  updatedAt: string;
  // Joined from current version (present in getFiles response)
  versionNumber: number | null;
  uploadStatus: UploadStatus | null;
  workflowStatus: WorkflowStatus | null;
  mimeType: string | null;
  sizeBytes: number | null;
  uploadedAt: string | null;
}

export interface ProjectFileVersion {
  id: string;
  fileId: string;
  versionNumber: number;
  s3Key: string;
  mimeType: string | null;
  sizeBytes: number | null;
  uploadStatus: UploadStatus;
  workflowStatus: WorkflowStatus;
  uploadedById: string;
  uploadedAt: string | null;
  isLatest: boolean;
  createdAt: string;
}

export interface ApprovalStep {
  id: string;
  requestId: string;
  fileId: string;
  versionId: string;
  stage: ApprovalStage;
  stepOrder: number;
  status: StepStatus;
  approverId: string | null;
  approverEmail: string | null;
  approverName: string | null;
  comment: string | null;
  requestedAt: string;
  respondedAt: string | null;
}

export interface ApprovalRequest {
  id: string;
  fileId: string;
  versionId: string;
  workflowType: DocumentType;
  status: ApprovalRequestStatus;
  requestedById: string;
  cancelledById: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FileDetail {
  file: ProjectFile;
  versions: ProjectFileVersion[];
  requests: ApprovalRequest[];
  stepsByRequest: Record<string, ApprovalStep[]>;
}

/** Data returned by the public magic link review endpoint. */
export interface MagicLinkReviewData {
  slug: string;
  stage: ApprovalStage;
  fileName: string;
  file: ProjectFile;
  version: ProjectFileVersion | null;
  step: Omit<ApprovalStep, "magicToken" | "magicTokenExpiresAt">;
  /** Presigned inline-view URL for the current version, or null if not ready to preview. */
  viewUrl: string | null;
}

// ── Project members (role-based) ─────────────────────────────────────────────

/** A single role assignment for a user on a project. */
export interface ProjectMember {
  id: string;
  projectId: string;
  userId: string;
  userName: string;
  userEmail: string;
  roleId: string;
  roleName: string;
  addedById: string;
  addedAt: string;
}

/** Grouped view: one entry per user with all their project roles. */
export interface UserMembership {
  userId: string;
  userName: string;
  userEmail: string;
  roles: Array<{
    memberId: string;
    roleId: string;
    roleName: string;
    addedById: string;
    addedAt: string;
  }>;
}

// ── Permissions ───────────────────────────────────────────────────────────────

export type PermissionLevel = "NOT_SET" | "NONE" | "VIEWER" | "FULL";

export interface RolePermissionEntry {
  roleId: string;
  roleName: string;
  /** Raw value stored — NOT_SET means inherit. */
  permission: PermissionLevel;
  /** Resolved effective value — always NONE | VIEWER | FULL. */
  resolvedPermission: "NONE" | "VIEWER" | "FULL";
  setById: string | null;
  setAt: string | null;
}

export interface FolderPermissionMatrix {
  stopInheritance: boolean;
  roles: RolePermissionEntry[];
}

// ── Audit log ─────────────────────────────────────────────────────────────────

export interface AuditLogEntry {
  id: string;
  entityType: "FOLDER" | "FILE";
  entityId: string;
  entityName: string;
  entityPath: string;
  roleId: string;
  roleName: string;
  previousPermission: string | null;
  newPermission: string;
  changeType: "SET" | "INHERITANCE_STOPPED" | "INHERITANCE_RESUMED" | "BULK_PUSH_DOWN";
  changedById: string;
  changedByName: string;
  changedAt: string;
}

// ── Client invitations ────────────────────────────────────────────────────────

export interface ClientInvitation {
  invitationId: string;
  projectId: string;
  userId: string;
  email: string;
  name: string;
  invitedById: string;
  invitedAt: string;
  acceptedAt: string | null;
  expiresAt: string;
  isActive: boolean;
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
