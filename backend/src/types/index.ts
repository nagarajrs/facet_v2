/**
 * src/types/index.ts
 *
 * Shared TypeScript types and interfaces used across the backend.
 * Centralising types here prevents circular imports and provides a
 * single source of truth for data shapes.
 */

import { Request } from "express";

// ── Auth ────────────────────────────────────────────────────────────────────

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
 * Extends the Express Request type so that authenticated routes can
 * access `req.admin` after the auth middleware runs.
 */
export interface AuthenticatedRequest extends Request {
  /** The verified JWT payload attached by the auth middleware. */
  admin: JwtPayload;
}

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
