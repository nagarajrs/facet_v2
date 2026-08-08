/**
 * src/db/seed.ts
 *
 * Database seeder for Archline.
 *
 * Creates (idempotently via onConflictDoNothing):
 *   - One default Xovo Systems admin account.
 *   - Three starter pricing plans (Starter, Professional, Enterprise).
 *   - Four system roles (Tenant Admin, Project Manager, Architect, Viewer).
 *
 * Safe to re-run — existing records are never overwritten.
 * Run via:  npm run db:seed
 *
 * NOTE: Change the default admin password immediately after first login
 * in any non-local environment.
 */

import bcrypt from "bcryptjs";
import { sql } from "drizzle-orm";
import { db } from "../config/database";
import { admins, pricingPlans, roles, documentTags } from "./schema";
import { provisionAllTenantSchemas } from "../services/tenantProvisioningService";

/** bcrypt salt rounds — 10 is the industry-standard security/performance balance. */
const SALT_ROUNDS = 10;

/**
 * Default Xovo Systems admin credentials for local development.
 * CHANGE THE PASSWORD IMMEDIATELY in staging and production.
 */
const DEFAULT_ADMIN = {
  email: "admin@xovosystems.com",
  password: "Admin@Xovo2024!",
  name: "Xovo Admin",
};

/**
 * System roles seeded by Xovo Systems.
 * isSystem = true protects these from deletion via the API.
 *
 * These roles serve two purposes:
 *   1. Employee role (tenant_users.roleId) — gates non-document actions (RBAC middleware).
 *   2. Project role (project_members.roleId) — determines folder/file document permissions.
 *
 * The "Client" role is special: locked to invited external clients, never assignable
 * as an employee role, and cannot be changed once set on a project member.
 */
const DEFAULT_ROLES = [
  {
    name: "Project Manager",
    description: "Leads projects. Has full document access bypass on assigned projects.",
    isSystem: true,
  },
  {
    name: "Senior Architect",
    description: "Second-stage approver for Design documents. Document access controlled per project.",
    isSystem: true,
  },
  {
    name: "Finance Manager",
    description: "Second-stage approver for Finance documents. Document access controlled per project.",
    isSystem: true,
  },
  {
    name: "Engineer",
    description: "Technical contributor on projects. Document access controlled per project.",
    isSystem: true,
  },
  {
    name: "Architect",
    description: "Design contributor on projects. Document access controlled per project.",
    isSystem: true,
  },
  {
    name: "Consultant",
    description: "External or part-time reviewer. Document access controlled per project.",
    isSystem: true,
  },
  {
    name: "Client",
    description: "External client invited to specific projects. Read-only by default. Cannot be changed.",
    isSystem: true,
  },
  {
    name: "HR Manager",
    description: "Can add, edit, and deactivate employee accounts. Document access controlled per project.",
    isSystem: true,
  },
  {
    name: "HR",
    description: "HR team member. Document access controlled per project.",
    isSystem: true,
  },
];

const DEFAULT_DOCUMENT_TAGS = [
  "Design",
  "Plans",
  "Structural",
  "Finance",
  "Contract",
  "BOQ",
];

/**
 * Initial pricing plans available to tenants at launch.
 * Prices are in USD per month.
 */
const PRICING_PLANS = [
  {
    name: "Starter",
    description:
      "Perfect for small architectural firms getting started with project management.",
    price: "49.00",
    currency: "INR",
    maxUsers: 5,
    maxProjects: 10,
    features: [
      "Up to 5 team members",
      "Up to 10 active projects",
      "Basic project management",
      "People directory",
      "Email support",
    ],
    isActive: true,
  },
  {
    name: "Professional",
    description:
      "For growing firms that need advanced project tracking and team collaboration.",
    price: "149.00",
    currency: "INR",
    maxUsers: 25,
    maxProjects: null,
    features: [
      "Up to 25 team members",
      "Unlimited projects",
      "Advanced Gantt scheduling",
      "Document management",
      "Time & utilization tracking",
      "Priority email support",
    ],
    isActive: true,
  },
  {
    name: "Enterprise",
    description:
      "Full-featured plan for large firms with complex workflows and compliance needs.",
    price: "299.00",
    currency: "INR",
    maxUsers: null,
    maxProjects: null,
    features: [
      "Unlimited team members",
      "Unlimited projects",
      "Advanced Gantt scheduling",
      "Document management",
      "Time & utilization tracking",
      "Custom roles & permissions",
      "SSO / SAML integration",
      "API access",
      "Dedicated account manager",
      "SLA-backed support",
    ],
    isActive: true,
  },
];

/**
 * Main seed function.
 * Uses onConflictDoNothing so the seed is safe to re-run at any time.
 */
async function main(): Promise<void> {
  console.log("🌱 Starting database seed...");

  // ── Admin ──────────────────────────────────────────────────────────────────
  const hashedPassword = await bcrypt.hash(DEFAULT_ADMIN.password, SALT_ROUNDS);

  await db
    .insert(admins)
    .values({
      email: DEFAULT_ADMIN.email,
      password: hashedPassword,
      name: DEFAULT_ADMIN.name,
    })
    .onConflictDoNothing({ target: admins.email });

  console.log(`✅ Admin seeded: ${DEFAULT_ADMIN.email}`);

  // ── Pricing plans ──────────────────────────────────────────────────────────
  for (const plan of PRICING_PLANS) {
    await db
      .insert(pricingPlans)
      .values(plan)
      .onConflictDoNothing({ target: pricingPlans.name });

    console.log(`✅ Pricing plan seeded: ${plan.name} ($${plan.price}/mo)`);
  }

  // ── Roles ──────────────────────────────────────────────────────────────────
  // All seeded roles are system roles (tenantId omitted → NULL), so the
  // conflict target must match the partial unique index that actually
  // governs system-role names (roles_system_name_unique, WHERE tenant_id IS
  // NULL) — a bare `target: roles.name` no longer matches anything, since
  // the old table-wide UNIQUE(name) constraint was replaced by that index.
  for (const role of DEFAULT_ROLES) {
    await db
      .insert(roles)
      .values(role)
      .onConflictDoNothing({ target: roles.name, where: sql`${roles.tenantId} is null` });

    console.log(`✅ Role seeded: ${role.name}`);
  }

  // ── Document tags ──────────────────────────────────────────────────────────
  for (const tagName of DEFAULT_DOCUMENT_TAGS) {
    await db
      .insert(documentTags)
      .values({ name: tagName })
      .onConflictDoNothing({ target: documentTags.name });

    console.log(`✅ Document tag seeded: ${tagName}`);
  }

  // ── Tenant schema migrations ───────────────────────────────────────────────
  // Re-provisions all existing tenant schemas so any new tables (e.g. tasks)
  // are added idempotently without a separate migration step.
  console.log("🔄 Provisioning tenant schemas...");
  await provisionAllTenantSchemas();

  console.log("✅ Seed complete.");
  process.exit(0);
}

main().catch((error) => {
  console.error("❌ Seed failed:", error);
  process.exit(1);
});
