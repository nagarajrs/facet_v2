/**
 * src/types/index.ts
 *
 * Shared TypeScript types for the Archline frontend.
 * These mirror the backend's data shapes so the frontend has full type safety
 * when working with API responses.
 */

// ── API Response Envelope ────────────────────────────────────────────────────

/**
 * Wrapper returned by every successful API call.
 * `data` is generic — typed per endpoint.
 */
export interface ApiSuccess<T> {
  success: true;
  data: T;
  message: string;
}

/**
 * Wrapper returned when the API responds with an error.
 */
export interface ApiError {
  success: false;
  error: {
    /** Machine-readable error code (e.g. "INVALID_CREDENTIALS"). */
    code: string;
    /** Human-readable description shown to the admin. */
    message: string;
  };
}

/** Union of success and error envelopes — the full API response shape. */
export type ApiResponse<T> = ApiSuccess<T> | ApiError;

// ── Admin ────────────────────────────────────────────────────────────────────

/**
 * Sanitized admin profile returned by GET /api/auth/me.
 * Password is never included.
 */
export interface Admin {
  id: string;
  email: string;
  name: string;
  createdAt: string; // ISO 8601 string (JSON serialized Date)
}

/**
 * Payload returned by POST /api/auth/login on success.
 */
export interface LoginResponse {
  token: string;
  admin: Admin;
}

// ── Tenant ───────────────────────────────────────────────────────────────────

/**
 * Lifecycle status values matching the backend TenantStatus enum.
 */
/**
 * INACTIVE is deprecated (superseded by SUSPENDED) — kept only so existing/
 * legacy rows still type-check; new writes never use it (see VALID_STATUSES
 * on the backend and STATUS_OPTIONS in TenantTable.tsx). PENDING_DELETION and
 * DELETED are reachable only via the dedicated request-deletion/purge flows,
 * never the generic status dropdown.
 */
export type TenantStatus =
  | "ACTIVE"
  | "SUSPENDED"
  | "TRIAL"
  | "INACTIVE"
  | "PENDING_DELETION"
  | "DELETED";

/**
 * A tenant record as returned by the API (includes nested plan summary).
 */
export interface Tenant {
  id: string;
  name: string;
  slug: string;
  email: string;
  phone: string | null;
  address: string | null;
  /** Public URL of the firm's logo (S3 URL or external URL), or null. */
  logo: string | null;
  /** Tenant's primary domain (e.g. "acmearchitects.com") — null for free-mail-provider tenants, who log in via workspace slug instead. */
  domain: string | null;
  /** True if this tenant's domain is a shared free-mail provider (Gmail, Outlook.com, etc.) — see backend/src/config/freeMailDomains.ts. */
  isFreeMailDomain: boolean;
  /** Brand hex color code (e.g. "#1A2B3C"), or null. */
  colorCode: string | null;
  status: TenantStatus;
  planId: string | null;
  plan: {
    id: string;
    name: string;
    price: string; // Decimal serialized as string by Prisma
    currency: string;
  } | null;
  // ── Deletion lifecycle ──────────────────────────────────────────────────
  pendingDeletionAt: string | null;
  scheduledPurgeAt: string | null;
  readyToPurge: boolean;
  readyToPurgeAt: string | null;
  deletedAt: string | null;
  deletionReason: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Paginated list response from GET /api/tenants.
 */
export interface TenantListResponse {
  tenants: Tenant[];
  total: number;
}

/**
 * Credentials for the initial administrator user of a new tenant.
 * Submitted as a nested object inside CreateTenantPayload.
 */
export interface TenantAdminPayload {
  /** Admin's display name. */
  name: string;
  /** Admin's login email. */
  email: string;
  /** Temporary password (minimum 8 characters). */
  password: string;
}

/**
 * Body sent to POST /api/tenants.
 */
export interface CreateTenantPayload {
  name: string;
  email: string;
  /** Primary domain — now required (e.g. "acmearchitects.com"). */
  domain: string;
  phone?: string;
  address?: string;
  planId?: string;
  /** Public URL of the firm's logo (from POST /api/upload/logo or external). */
  logo?: string;
  /** Brand hex color code (e.g. "#1A2B3C"). */
  colorCode?: string;
  /** Initial admin user created alongside the tenant. */
  adminUser: TenantAdminPayload;
}

/**
 * Body sent to PUT /api/tenants/:id.
 */
export interface UpdateTenantPayload {
  name?: string;
  email?: string;
  phone?: string;
  address?: string;
  domain?: string;
  planId?: string | null;
  /** Updated logo URL. Pass null to remove. */
  logo?: string | null;
  /** Updated brand hex color. Pass null to remove. */
  colorCode?: string | null;
  /** Optional admin credential update. Omit fields to leave unchanged. */
  adminUser?: {
    name?: string;
    email?: string;
    /** Leave blank to keep the current password unchanged. */
    password?: string;
  };
}

/**
 * Response payload from POST /api/upload/logo.
 */
export interface UploadLogoResponse {
  /** The public S3 URL of the uploaded logo image. */
  url: string;
}

// ── Role ─────────────────────────────────────────────────────────────────────

/**
 * A role record as returned by GET /api/roles.
 */
export interface Role {
  id: string;
  name: string;
  description: string | null;
  /** True for system roles seeded by Xovo Systems — cannot be deleted. */
  isSystem: boolean;
  /** Always null for roles the admin console can see — a non-null value marks a tenant's own custom role. */
  tenantId: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Body sent to POST /api/roles.
 */
export interface CreateRolePayload {
  name: string;
  description?: string;
}

/**
 * Body sent to PUT /api/roles/:id.
 */
export interface UpdateRolePayload {
  name?: string;
  description?: string;
}

// ── Tenant User ───────────────────────────────────────────────────────────────

/**
 * A user belonging to a specific tenant (an employee of the architectural firm).
 * Password is never returned by the API.
 */
export interface TenantUser {
  id: string;
  tenantId: string;
  name: string;
  email: string;
  isAdmin: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

// ── Pricing Plan ─────────────────────────────────────────────────────────────

/**
 * A pricing plan record as returned by the API.
 * Includes `_count.tenants` for the admin overview.
 */
export interface PricingPlan {
  id: string;
  name: string;
  description: string | null;
  price: string; // Decimal → string from Prisma JSON serialization
  currency: string;
  maxUsers: number | null;
  maxProjects: number | null;
  features: string[];
  isActive: boolean;
  _count: {
    tenants: number;
  };
  createdAt: string;
  updatedAt: string;
}

/**
 * Body sent to POST /api/pricing.
 */
export interface CreatePricingPlanPayload {
  name: string;
  description?: string;
  price: number;
  currency?: string;
  maxUsers?: number | null;
  maxProjects?: number | null;
  features?: string[];
}

/**
 * Body sent to PUT /api/pricing/:id.
 */
export interface UpdatePricingPlanPayload {
  name?: string;
  description?: string;
  price?: number;
  currency?: string;
  maxUsers?: number | null;
  maxProjects?: number | null;
  features?: string[];
  isActive?: boolean;
}
