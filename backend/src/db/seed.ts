/**
 * src/db/seed.ts
 *
 * Database seeder for Facet v2.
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
import { db } from "../config/database";
import { admins, pricingPlans, roles } from "./schema";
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
 * Tenant admins will assign these roles to their staff in the future tenant portal.
 */
const DEFAULT_ROLES = [
  {
    name: "Tenant Admin",
    description:
      "Full administrative access to the tenant portal. Can manage users, projects, and settings.",
    isSystem: true,
  },
  {
    name: "HR Manager",
    description:
      "Can add, edit, and deactivate employee accounts. Cannot create projects or access financial data.",
    isSystem: true,
  },
  {
    name: "Project Manager",
    description:
      "Can create and manage projects, assign team members, and track deliverables.",
    isSystem: true,
  },
  {
    name: "Architect",
    description:
      "Can view and contribute to assigned projects, upload drawings, and log time.",
    isSystem: true,
  },
  {
    name: "Viewer",
    description:
      "Read-only access to projects and reports. Cannot create or modify any records.",
    isSystem: true,
  },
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
  for (const role of DEFAULT_ROLES) {
    await db
      .insert(roles)
      .values(role)
      .onConflictDoNothing({ target: roles.name });

    console.log(`✅ Role seeded: ${role.name}`);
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
