/**
 * src/types/index.ts
 *
 * Shared TypeScript types and interfaces used across the backend.
 * Centralising types here prevents circular imports and provides a
 * single source of truth for data shapes.
 */

import { Request } from "express";

// ── Auth ─────────────────────────────────────────────────────────────────────

/**
 * The payload encoded inside a JWT issued to an admin after login.
 * Keep this minimal — sensitive data should never be stored in a token.
 */
export interface JwtPayload {
  /** The admin's CUID (primary key in the admins table). */
  adminId: string;

  /** Admin email address — used for display and audit purposes. */
  email: string;

  /** Role is always 'ADMIN' for admin-console tokens. */
  role: "ADMIN";
}

/**
 * The payload encoded inside a JWT issued to a tenant portal user.
 * Keep this minimal — sensitive data should never be stored in a token.
 */
export interface TenantJwtPayload {
  /** The tenant user's primary key in tenant_users. */
  userId: string;

  /** The tenant's primary key in tenants. */
  tenantId: string;

  /** The tenant's URL-safe slug — used to scope per-tenant schema queries. */
  tenantSlug: string;

  /** User's login email. */
  email: string;

  /** User's display name. */
  name: string;

  /** True for the initial admin user created at tenant onboarding. */
  isAdmin: boolean;

  /** FK to the roles table — null when no role is assigned. */
  roleId: string | null;

  /** Role name resolved at login — null when no role is assigned. */
  roleName: string | null;
}

/**
 * Extends Express's global Request type with both admin and tenant payloads.
 * Both are optional at the type level; middleware guarantees presence on
 * protected routes before any handler runs.
 */
declare global {
  namespace Express {
    interface Request {
      admin: JwtPayload;
      tenantUser: TenantJwtPayload;
    }
  }
}

/** Type alias kept for backward-compatibility across controllers and middleware. */
export type AuthenticatedRequest = Request;

// ── API Response Envelope ────────────────────────────────────────────────────

/**
 * Standard success response shape returned by all API endpoints.
 * `data` carries the actual payload; `message` is human-readable.
 */
export interface ApiSuccess<T = unknown> {
  success: true;
  data: T;
  message: string;
}

/**
 * Standard error response shape returned when an operation fails.
 */
export interface ApiError {
  success: false;
  error: {
    /** Machine-readable error code (e.g. "INVALID_CREDENTIALS"). */
    code: string;
    /** Human-readable description of what went wrong. */
    message: string;
  };
}

/** Union of both envelope types — the full response shape. */
export type ApiResponse<T = unknown> = ApiSuccess<T> | ApiError;

// ── Tenant ───────────────────────────────────────────────────────────────────

/**
 * Credentials for the initial administrator user of a new tenant.
 * Nested inside CreateTenantDto and required at tenant creation time.
 */
export interface TenantAdminDto {
  /** Admin's display name (e.g. "Jane Smith"). */
  name: string;

  /** Admin's login email — must be unique within the tenant. */
  email: string;

  /**
   * Temporary password for the admin's first login.
   * Must be at least 8 characters. The admin should change it on first login.
   * Stored as a bcrypt hash — plain text is never persisted.
   */
  password: string;
}

/**
 * Body expected when creating a new tenant via POST /api/tenants.
 */
export interface CreateTenantDto {
  /** Legal/display name of the architectural firm. */
  name: string;

  /** URL-safe slug (auto-generated from name if not provided). */
  slug?: string;

  /** Primary billing/contact email. */
  email: string;

  /** Tenant's primary domain — required (e.g. "acmearchitects.com"). */
  domain: string;

  /** Optional phone number. */
  phone?: string;

  /** Optional mailing address. */
  address?: string;

  /** Optional plan ID to assign at creation time. */
  planId?: string;

  /**
   * Public URL of the firm's logo.
   * Either an S3 URL returned by POST /api/upload/logo, or an external URL.
   */
  logo?: string;

  /** Brand hex color code (e.g. "#1A2B3C"). Must match /^#[0-9A-Fa-f]{6}$/. */
  colorCode?: string;

  /**
   * Initial admin user for the tenant.
   * Created in the same database transaction as the tenant record.
   */
  adminUser: TenantAdminDto;
}

/**
 * Body accepted for updating an existing tenant via PUT /api/tenants/:id.
 * All fields are optional — only supplied fields are updated.
 */
export interface UpdateTenantDto {
  name?: string;
  email?: string;
  phone?: string;
  address?: string;
  planId?: string | null;
  /** Updated logo URL. Pass null to remove. */
  logo?: string | null;
  /** Updated primary domain. */
  domain?: string;
  /** Updated brand hex color code. Pass null to remove. */
  colorCode?: string | null;
  /** Optional admin user credential update. Only fields provided are changed. */
  adminUser?: {
    name?: string;
    email?: string;
    /** Plain-text password — omit to keep the current password unchanged. */
    password?: string;
  };
}

// ── Role ─────────────────────────────────────────────────────────────────────

/**
 * Body expected when creating a role via POST /api/roles.
 */
export interface CreateRoleDto {
  /** Human-readable role name (must be unique, e.g. "Project Manager"). */
  name: string;

  /** Optional description explaining what this role allows. */
  description?: string;
}

/**
 * Body accepted when updating a role via PUT /api/roles/:id.
 */
export interface UpdateRoleDto {
  /** Updated role name. */
  name?: string;
  /** Updated description. */
  description?: string;
}

// ── Project ───────────────────────────────────────────────────────────────────

/**
 * Body expected when creating a project via POST /api/tenant/projects.
 */
export interface CreateProjectDto {
  /** Project display name (required). */
  name: string;
  /** Location / site address. */
  location?: string;
  /** Budget in Indian Rupees Crore (e.g. 1.5 = ₹1.5 Cr). */
  budget?: number;
  /** Expected handover date — ISO 8601 date string (YYYY-MM-DD). */
  handoverDate?: string;
  /** Client / firm name. */
  clientName?: string;
  /** Project description or scope notes. */
  description?: string;
  /** tenant_users.id of the assigned Project Manager. */
  assignedPmId?: string;
  /** tenant_users.id of the assigned Senior Architect. */
  assignedSaId?: string;
  /** tenant_users.id of the assigned Finance Manager. */
  assignedFmId?: string;
  /** tenant_users.id of an internal consultant (has system account). */
  consultantId?: string;
  /** Email for an external consultant (no system account). */
  consultantEmail?: string;
  /** Client contact email — receives magic link for document approval. */
  clientEmail?: string;
  /** Client contact mobile in E.164 format (e.g. +919876543210) — receives SMS. */
  clientMobile?: string;
}

/**
 * Body accepted for updating a project via PUT /api/tenant/projects/:id.
 * All fields are optional — only supplied fields are updated.
 */
export interface UpdateProjectDto {
  name?: string;
  location?: string | null;
  budget?: number | null;
  handoverDate?: string | null;
  clientName?: string | null;
  description?: string | null;
  assignedPmId?: string | null;
  assignedSaId?: string | null;
  assignedFmId?: string | null;
  consultantId?: string | null;
  consultantEmail?: string | null;
  clientEmail?: string | null;
  clientMobile?: string | null;
}

// ── Document workflow ─────────────────────────────────────────────────────────

/** Body for POST /api/tenant/projects/:id/documents/upload-url */
export interface CreateUploadUrlDto {
  folderId?: string | null;
  fileName: string;
  mimeType: string;
  tags?: string[];
  documentType?: "DESIGN" | "FINANCE" | null;
}

/** Body for POST /api/tenant/projects/:id/documents/files/:fileId/confirm-upload */
export interface ConfirmUploadDto {
  versionId: string;
  sizeBytes: number;
}

/** Body for POST /api/tenant/projects/:id/documents/files/:fileId/new-version-url */
export interface NewVersionUploadUrlDto {
  mimeType: string;
}

/** Body for POST /api/tenant/projects/:id/documents/files/:fileId/confirm-new-version */
export interface ConfirmNewVersionDto {
  versionId: string;
  sizeBytes: number;
}

/** Body for POST /api/tenant/projects/:id/documents/files/:fileId/restore-version */
export interface RestoreVersionDto {
  versionId: string;
}

/** Body for POST /api/tenant/projects/:id/documents/files/:fileId/approve or /reject */
export interface ApprovalDecisionDto {
  decision: "APPROVE" | "REJECT";
  comment: string;
}

/** Body for POST /api/public/review/:token */
export interface MagicLinkDecisionDto {
  decision: "APPROVE" | "REJECT";
  comment?: string;
}

/** Body for POST /api/tenant/projects/:id/documents/folders */
export interface CreateFolderDto {
  name: string;
  parentId?: string | null;
  tags?: string[];
  documentType?: "DESIGN" | "FINANCE" | null;
}

// ── Employee ──────────────────────────────────────────────────────────────────

/**
 * Body expected when creating a tenant employee via POST /api/tenant/employees.
 */
export interface CreateEmployeeDto {
  name: string;
  email: string;
  /** Plain-text password — will be bcrypt-hashed before storage. */
  password: string;
  /** Role ID to assign — omit or null for no role. */
  roleId?: string | null;
  /** Whether the new account should have full admin access. */
  isAdmin?: boolean;
}

/**
 * Body accepted when updating a tenant employee via PUT /api/tenant/employees/:id.
 * All fields are optional — only supplied fields are updated.
 */
export interface UpdateEmployeeDto {
  name?: string;
  email?: string;
  /** Plain-text password — omit or leave empty to keep the current password. */
  password?: string;
  /** Updated role assignment — null to remove the role. */
  roleId?: string | null;
  /** Only admins may change the isAdmin flag of another user. */
  isAdmin?: boolean;
}

// ── Task ─────────────────────────────────────────────────────────────────────

export type TaskStatus = "TODO" | "IN_PROGRESS" | "DONE" | "BLOCKED";
export type TaskPriority = "LOW" | "MEDIUM" | "HIGH";

/**
 * Body expected when creating a task via POST /api/tenant/tasks.
 */
export interface CreateTaskDto {
  projectId: string;
  title: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  /** tenant_users.id of the assignee — null to leave unassigned. */
  assignedToId?: string | null;
  /** ISO date string "YYYY-MM-DD". */
  dueDate?: string | null;
}

/**
 * Body accepted when updating a task via PUT /api/tenant/tasks/:id.
 * All fields are optional — only supplied fields are updated.
 */
export interface UpdateTaskDto {
  projectId?: string;
  title?: string;
  description?: string | null;
  status?: TaskStatus;
  priority?: TaskPriority;
  assignedToId?: string | null;
  dueDate?: string | null;
}

// ── Permission system ─────────────────────────────────────────────────────────

/** Body for POST /api/tenant/projects/:id/members */
export interface AddMemberDto {
  userId: string;
  /** roles.id to assign on this project. Client role is blocked — use client invite instead. */
  roleId: string;
}

/** Body for DELETE /api/tenant/projects/:id/members/:memberId — no body required. */

/** Body for POST /api/tenant/projects/:id/documents/folders/:folderId/permissions */
export interface SetFolderPermissionDto {
  roleId: string;
  /** NOT_SET | NONE | VIEWER | FULL */
  permission: string;
}

/** Body for POST /api/tenant/projects/:id/documents/folders/:folderId/push-down */
export interface PushDownDto {
  roleId: string;
  permission: string;
  /** Folder IDs to skip when pushing down (subtrees excluded). */
  excludeFolderIds?: string[];
}

/** Body for PATCH /api/tenant/projects/:id/documents/folders/:folderId/inheritance */
export interface ToggleInheritanceDto {
  stopInheritance: boolean;
}

/** Body for POST /api/tenant/projects/:id/documents/files/:fileId/permissions */
export interface SetFilePermissionDto {
  roleId: string;
  permission: string;
}

// ── Audit log ─────────────────────────────────────────────────────────────────

/** Query params for GET /api/tenant/projects/:id/audit */
export interface AuditQueryDto {
  entityId?: string;
  entityType?: "FOLDER" | "FILE";
  changeType?: string;
  /** ISO 8601 date string */
  fromDate?: string;
  /** ISO 8601 date string */
  toDate?: string;
  limit?: number;
  offset?: number;
}

// ── Client invitation ─────────────────────────────────────────────────────────

/** Body for POST /api/tenant/projects/:id/clients/invite */
export interface InviteClientDto {
  email: string;
  name: string;
  /** Custom expiry in hours. Defaults to 48. */
  expiresInHours?: number;
}

/** Body for POST /api/tenant/auth/complete-first-login */
export interface CompleteFirstLoginDto {
  newPassword: string;
}

// ── PricingPlan ──────────────────────────────────────────────────────────────

/**
 * Body expected when creating a pricing plan via POST /api/pricing.
 */
export interface CreatePricingPlanDto {
  /** Human-readable plan name (must be unique). */
  name: string;

  /** Optional marketing description. */
  description?: string;

  /** Monthly price in the specified currency. */
  price: number;

  /** ISO 4217 currency code (defaults to "USD"). */
  currency?: string;

  /** Maximum seats; omit or null for unlimited. */
  maxUsers?: number | null;

  /** Maximum active projects; omit or null for unlimited. */
  maxProjects?: number | null;

  /** Array of feature strings describing plan inclusions. */
  features?: string[];
}

/**
 * Body accepted when updating a pricing plan via PUT /api/pricing/:id.
 */
export interface UpdatePricingPlanDto {
  name?: string;
  description?: string;
  price?: number;
  currency?: string;
  maxUsers?: number | null;
  maxProjects?: number | null;
  features?: string[];
  isActive?: boolean;
}
