/**
 * src/db/schema.ts
 *
 * Drizzle ORM schema for the Facet v2 platform database (public schema).
 *
 * Tables (public schema):
 *   - admins           — Xovo Systems internal admin users
 *   - pricing_plans    — Subscription tiers assignable to tenants
 *   - roles            — System-wide role definitions for tenant staff
 *   - tenants          — Architectural firms subscribed to Facet
 *   - tenant_users     — Users belonging to each tenant firm (FK to roles)
 *   - templates        — Folder structure templates for project document stores
 *   - template_folders — Nodes in a template's folder tree (self-referential)
 *
 * Roles is defined before tenant_users so the roleId FK reference resolves.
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
import { relations } from "drizzle-orm";

// ── Enums ─────────────────────────────────────────────────────────────────────

/**
 * Lifecycle states for a tenant account.
 * Stored as a native PostgreSQL enum — the DB rejects any other value.
 */
export const tenantStatusEnum = pgEnum("tenant_status", [
  "ACTIVE",
  "SUSPENDED",
  "TRIAL",
  "INACTIVE",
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

// ── Roles ─────────────────────────────────────────────────────────────────────

/**
 * System-wide role definitions managed by Xovo Systems admins.
 * Defined before tenant_users so the roleId FK can reference roles.id.
 *
 * isSystem = true  → seeded by Xovo Systems, API delete is blocked (403).
 * isSystem = false → custom roles, freely creatable/deletable via admin console.
 */
export const roles = pgTable("roles", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),

  /** Role name (e.g. "Project Manager"). Must be unique across all roles. */
  name: text("name").notNull().unique(),

  description: text("description"),

  /** True for Xovo-seeded roles that cannot be deleted via the API. */
  isSystem: boolean("is_system").notNull().default(false),

  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .notNull()
    .$onUpdateFn(() => new Date()),
});

// ── Tenants ───────────────────────────────────────────────────────────────────

/**
 * Architectural firms subscribed to the Facet platform (one record per firm).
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
   */
  domain: text("domain").notNull().unique(),

  /** Brand hex color code (e.g. "#1A2B3C") applied in the tenant portal UI. */
  colorCode: text("color_code"),

  status: tenantStatusEnum("status").notNull().default("TRIAL"),

  planId: text("plan_id").references(() => pricingPlans.id),

  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .notNull()
    .$onUpdateFn(() => new Date()),
});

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

export const rolesRelations = relations(roles, ({ many }) => ({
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
