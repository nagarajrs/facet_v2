/**
 * src/db/schema.ts
 *
 * Drizzle ORM schema for the Archline platform database (public schema).
 *
 * Tables (public schema):
 *   - admins           — Xovo Systems internal admin users
 *   - pricing_plans    — Subscription tiers assignable to tenants
 *   - tenants          — Architectural firms subscribed to Archline
 *   - roles            — Role definitions for tenant staff (tenantId NULL = system-wide, set = tenant-private)
 *   - tenant_users     — Users belonging to each tenant firm (FK to roles)
 *   - templates        — Folder structure templates for project document stores
 *   - template_folders — Nodes in a template's folder tree (self-referential)
 *
 * Table order matters for FK resolution: tenants before roles (roles.tenantId
 * references tenants.id), roles before tenant_users (tenant_users.roleId
 * references roles.id).
 */

import {
  pgTable,
  pgEnum,
  text,
  boolean,
  timestamp,
  numeric,
  integer,
  jsonb,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";

// ── Enums ─────────────────────────────────────────────────────────────────────

/**
 * Lifecycle states for a tenant account.
 * Stored as a native PostgreSQL enum — the DB rejects any other value.
 *
 * ACTIVE/TRIAL ⇄ SUSPENDED (reversible, no timer) → PENDING_DELETION (explicit
 * delete action, 30-day grace period) → DELETED (terminal tombstone — the row
 * survives with status=DELETED for audit history; the tenant's Postgres schema
 * and S3 objects are what actually get purged). See tenantService.ts's
 * ALLOWED_TRANSITIONS for the enforced state machine.
 *
 * INACTIVE is deprecated in favor of SUSPENDED (kept in the enum only because
 * native PG enums can't cheaply drop values; unreachable in application code).
 */
export const tenantStatusEnum = pgEnum("tenant_status", [
  "ACTIVE",
  "SUSPENDED",
  "TRIAL",
  "INACTIVE",
  "PENDING_DELETION",
  "DELETED",
]);

/** TypeScript union derived from the enum values. */
export type TenantStatus = (typeof tenantStatusEnum.enumValues)[number];

// ── Admins ────────────────────────────────────────────────────────────────────

/**
 * Xovo Systems internal admin users with access to the admin console.
 * Future: authentication will be delegated to Xovo Systems SSO (Azure AD).
 */
export const admins = pgTable("admins", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),

  email: text("email").notNull().unique(),

  /** bcrypt-hashed password. Plain-text is never stored or logged. */
  password: text("password").notNull(),

  name: text("name").notNull(),

  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .notNull()
    .$onUpdateFn(() => new Date()),
});

// ── Pricing Plans ─────────────────────────────────────────────────────────────

/**
 * Subscription tiers created by Xovo Systems and assigned to tenant accounts.
 * Soft-deleted via isActive = false rather than hard-deleted when tenants are subscribed.
 */
export const pricingPlans = pgTable("pricing_plans", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),

  name: text("name").notNull().unique(),
  description: text("description"),

  /** Monthly price — numeric(10,2) prevents float rounding for currency. */
  price: numeric("price", { precision: 10, scale: 2 }).notNull(),

  currency: text("currency").notNull().default("INR"),

  maxUsers: integer("max_users"),
  maxProjects: integer("max_projects"),

  /** JSON array of feature strings, e.g. ["Gantt charts", "API access"]. */
  features: jsonb("features").$type<string[]>().notNull().default([]),

  /** False when the plan is deactivated (soft-delete). */
  isActive: boolean("is_active").notNull().default(true),

  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .notNull()
    .$onUpdateFn(() => new Date()),
});

// ── Tenants ───────────────────────────────────────────────────────────────────

/**
 * Architectural firms subscribed to the Archline platform (one record per firm).
 * Their project/people data lives in a dedicated per-tenant PostgreSQL schema.
 */
export const tenants = pgTable("tenants", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),

  name: text("name").notNull(),

  /**
   * URL-safe slug (e.g. "acme-architects").
   * Used as the PostgreSQL schema name: tenant_{slug}.
   */
  slug: text("slug").notNull().unique(),

  email: text("email").notNull().unique(),
  phone: text("phone"),
  address: text("address"),

  /** Public URL of the firm's logo (S3 or external). */
  logo: text("logo"),

  /**
   * Tenant's primary domain (e.g. "acmearchitects.com").
   * UNIQUE — used to identify the tenant from the user's email at login.
   *
   * NULL for tenants on a shared free-mail provider (Gmail, Outlook.com,
   * etc. — see isFreeMailDomain / config/freeMailDomains.ts): a domain like
   * "gmail.com" can't uniquely identify one firm, so those tenants are
   * resolved by slug (workspace ID) instead. Postgres unique indexes allow
   * multiple NULLs, so any number of free-mail tenants can coexist.
   */
  domain: text("domain").unique(),

  /** True if `domain` is a shared free-mail provider — this tenant's users log in via workspace slug, not domain lookup. */
  isFreeMailDomain: boolean("is_free_mail_domain").notNull().default(false),

  /** Brand hex color code (e.g. "#1A2B3C") applied in the tenant portal UI. */
  colorCode: text("color_code"),

  status: tenantStatusEnum("status").notNull().default("TRIAL"),

  planId: text("plan_id").references(() => pricingPlans.id),

  // ── Deletion lifecycle (SUSPENDED → PENDING_DELETION → DELETED) ─────────────

  /** Set when the tenant enters PENDING_DELETION; anchors the 30-day window. */
  pendingDeletionAt: timestamp("pending_deletion_at"),

  /** pendingDeletionAt + 30 days, computed once at entry (no recompute drift). */
  scheduledPurgeAt: timestamp("scheduled_purge_at"),

  /** Day-numbers (1/15/25) whose warning notice has already been sent — prevents double-sends across sweep runs. */
  deletionNoticesSent: jsonb("deletion_notices_sent").$type<number[]>().notNull().default([]),

  /** Flipped true by the daily sweep once scheduledPurgeAt has elapsed. Gates the normal (non-GDPR) purge lane. */
  readyToPurge: boolean("ready_to_purge").notNull().default(false),

  readyToPurgeAt: timestamp("ready_to_purge_at"),

  /** Set once purgeTenant() completes — the tombstone timestamp. */
  deletedAt: timestamp("deleted_at"),

  /** "STANDARD" or "GDPR_ERASURE" (+ optional free-text note appended by the caller). */
  deletionReason: text("deletion_reason"),

  /** Audit: which admin clicked "Delete" (entered PENDING_DELETION). */
  deletionRequestedByAdminId: text("deletion_requested_by_admin_id").references(() => admins.id, { onDelete: "set null" }),

  /** Audit: which admin confirmed the second, purge-executing step. */
  purgeConfirmedByAdminId: text("purge_confirmed_by_admin_id").references(() => admins.id, { onDelete: "set null" }),

  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .notNull()
    .$onUpdateFn(() => new Date()),
});

// ── Roles ─────────────────────────────────────────────────────────────────────

/**
 * Role definitions for tenant staff. Defined after tenants (so tenantId can
 * reference tenants.id) and before tenant_users (so tenant_users.roleId can
 * reference roles.id).
 *
 * tenantId = null  → system-wide role, managed by Xovo Systems admins via the
 *                     admin console. isSystem is always true for these.
 * tenantId = <id>  → a tenant's own custom role, visible only to that tenant
 *                     (and platform admins) — mirrors the templates table's
 *                     nullable-tenantId "NULL = platform-wide" pattern.
 *
 * Uniqueness is enforced by two partial indexes rather than one composite
 * UNIQUE(tenant_id, name): Postgres treats NULL <> NULL, so a plain composite
 * unique would let two different system roles collide-free even if given the
 * same name. roles_system_name_unique keeps system role names unique among
 * themselves; roles_tenant_name_unique keeps a tenant's own role names unique
 * within that tenant, while allowing different tenants to reuse the same name.
 *
 * isSystem = true  → seeded by Xovo Systems, API delete/edit is blocked (403).
 * isSystem = false → custom roles (admin-console platform-wide ones, or a
 *                     tenant's own), freely creatable/deletable via their
 *                     respective API.
 */
export const roles = pgTable(
  "roles",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),

    tenantId: text("tenant_id").references(() => tenants.id, { onDelete: "cascade" }),

    /** Role name (e.g. "Project Manager"). Uniqueness scoped by tenantId — see partial indexes below. */
    name: text("name").notNull(),

    description: text("description"),

    /** True for Xovo-seeded roles that cannot be deleted/edited via the API. */
    isSystem: boolean("is_system").notNull().default(false),

    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .notNull()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("roles_system_name_unique")
      .on(table.name)
      .where(sql`${table.tenantId} IS NULL`),
    uniqueIndex("roles_tenant_name_unique")
      .on(table.tenantId, table.name)
      .where(sql`${table.tenantId} IS NOT NULL`),
  ]
);

// ── Tenant Users ──────────────────────────────────────────────────────────────

/**
 * Employees / staff belonging to a tenant firm.
 * The first record per tenant (isAdmin = true) is created atomically at onboarding.
 * Tenant admins and HR Managers manage the full user list via the tenant portal.
 *
 * roleId — optional FK to the platform roles table (nullable).
 *          Assigned by tenant admins when creating or editing an employee.
 */
export const tenantUsers = pgTable(
  "tenant_users",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),

    /**
     * FK to the owning tenant.
     * onDelete: "cascade" — deleting a tenant removes all their users.
     */
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),

    name: text("name").notNull(),

    /**
     * Login email — unique within the tenant.
     * The same email can exist across different tenants.
     */
    email: text("email").notNull(),

    /** bcrypt-hashed password. Never stored or logged in plain text. */
    password: text("password").notNull(),

    /** True for the initial admin user created at tenant onboarding. */
    isAdmin: boolean("is_admin").notNull().default(false),

    isActive: boolean("is_active").notNull().default(true),

    /**
     * Optional role assignment — FK to the platform roles table.
     * onDelete: "set null" — deleting a role clears it from users rather than cascade.
     */
    roleId: text("role_id").references(() => roles.id, { onDelete: "set null" }),

    /**
     * True for invited users (e.g. Client role) who must set a permanent
     * password on first login. Cleared to false after they do.
     */
    mustChangePassword: boolean("must_change_password").notNull().default(false),

    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .notNull()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    /** Email must be unique within a tenant. */
    uniqueIndex("tenant_users_tenant_id_email_unique").on(
      table.tenantId,
      table.email
    ),
  ]
);

// ── Password reset tokens ────────────────────────────────────────────────────

/**
 * Single-use, time-limited tokens for tenant-portal self-service password
 * reset. A dedicated table (rather than columns bolted onto tenantUsers) so
 * multiple outstanding requests for the same user don't clobber each
 * other's audit trail — each request gets its own row.
 */
export const passwordResetTokens = pgTable("password_reset_tokens", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),

  userId: text("user_id")
    .notNull()
    .references(() => tenantUsers.id, { onDelete: "cascade" }),

  /** crypto.randomBytes(32).toString("hex") — 256 bits of entropy. */
  token: text("token").notNull().unique(),

  expiresAt: timestamp("expires_at").notNull(),

  /** Set once the token is redeemed — tokens are single-use. */
  usedAt: timestamp("used_at"),

  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// ── Templates ─────────────────────────────────────────────────────────────────

/**
 * Folder-structure templates used to bootstrap a project's document store.
 *
 * tenantId = null  → platform template created by a Xovo Systems admin; visible to all tenants.
 * tenantId = <id>  → tenant-private template; visible only to that tenant (and platform admins).
 */
export const templates = pgTable("templates", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  name: text("name").notNull(),
  description: text("description"),
  tenantId: text("tenant_id").references(() => tenants.id, { onDelete: "cascade" }),
  createdByAdminId: text("created_by_admin_id").references(() => admins.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull().$onUpdateFn(() => new Date()),
});

/**
 * Individual folder nodes inside a template's folder tree.
 * parentId = null → root-level folder.
 * Self-referential: no DB FK to avoid circular dependency; integrity is enforced in the service layer.
 */
export const templateFolders = pgTable("template_folders", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  templateId: text("template_id").notNull().references(() => templates.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  parentId: text("parent_id"),
  sortOrder: integer("sort_order").notNull().default(0),
  /** Tag names (e.g. ["Design", "Plans"]) inherited by files created in this folder. */
  tags: jsonb("tags").$type<string[]>().notNull().default([]),
  /** DESIGN | FINANCE — drives which approval workflow applies. */
  documentType: text("document_type"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// ── Template Folder Role Permissions ─────────────────────────────────────────
/**
 * Role-permission assignments on individual template folders.
 * Applied to project folder_role_permissions when a project is scaffolded from a template.
 *
 * applyToSubdirectories = true  → push this permission down to all child template folders
 *   (excludedFolderIds lists template folder IDs to skip during the push-down).
 */
export const templateFolderRolePermissions = pgTable("template_folder_role_permissions", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  templateFolderId: text("template_folder_id")
    .notNull()
    .references(() => templateFolders.id, { onDelete: "cascade" }),
  /** roles.id from the same public schema. */
  roleId: text("role_id").notNull().references(() => roles.id, { onDelete: "cascade" }),
  /** NOT_SET | NONE | VIEWER | FULL */
  permission: text("permission").notNull().default("NOT_SET"),
  /** When true, push this permission to all child folders at project-creation time. */
  applyToSubdirectories: boolean("apply_to_subdirectories").notNull().default(false),
  /** Template folder IDs to exclude from the push-down. */
  excludedFolderIds: jsonb("excluded_folder_ids").$type<string[]>().notNull().default([]),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// ── Document Tags ─────────────────────────────────────────────────────────────

/**
 * Platform-managed tag vocabulary — defined by Xovo Systems admins.
 * Tag names (not IDs) are stored directly in project_folders.tags and
 * project_files.tags as text arrays for query simplicity.
 */
export const documentTags = pgTable("document_tags", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  name: text("name").notNull().unique(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// ── Relations ─────────────────────────────────────────────────────────────────

export const tenantsRelations = relations(tenants, ({ one, many }) => ({
  plan: one(pricingPlans, {
    fields: [tenants.planId],
    references: [pricingPlans.id],
  }),
  tenantUsers: many(tenantUsers),
}));

export const pricingPlansRelations = relations(pricingPlans, ({ many }) => ({
  tenants: many(tenants),
}));

export const rolesRelations = relations(roles, ({ one, many }) => ({
  tenant: one(tenants, { fields: [roles.tenantId], references: [tenants.id] }),
  tenantUsers: many(tenantUsers),
}));

export const tenantUsersRelations = relations(tenantUsers, ({ one }) => ({
  tenant: one(tenants, {
    fields: [tenantUsers.tenantId],
    references: [tenants.id],
  }),
  role: one(roles, {
    fields: [tenantUsers.roleId],
    references: [roles.id],
  }),
}));
