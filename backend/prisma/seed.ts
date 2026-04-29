/**
 * prisma/seed.ts
 *
 * Database seeder for Facet v2.
 *
 * Creates:
 *   - One default Xovo Systems admin account.
 *   - Three starter pricing plans (Starter, Professional, Enterprise).
 *
 * Run via:  npm run prisma:seed
 *
 * NOTE: The default admin password must be changed immediately after
 * first login in any environment beyond local development.
 */

import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

/** Prisma client instance used exclusively for seeding. */
const prisma = new PrismaClient();

/**
 * Number of bcrypt salt rounds.
 * 10 is the industry-standard balance between security and performance.
 */
const SALT_ROUNDS = 10;

/**
 * Default admin credentials seeded for local development.
 * CHANGE IMMEDIATELY in staging / production.
 */
const DEFAULT_ADMIN = {
  email: "admin@xovosystems.com",
  password: "Admin@Xovo2024!",
  name: "Xovo Admin",
};

/**
 * Default roles seeded by Xovo Systems.
 * These are system roles (isSystem = true) and cannot be deleted via the API.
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
 * Initial pricing plans available to tenants.
 * Prices are in USD per month.
 */
const PRICING_PLANS = [
  {
    name: "Starter",
    description:
      "Perfect for small architectural firms getting started with project management.",
    price: 49.0,
    currency: "USD",
    maxUsers: 5,
    maxProjects: 10,
    features: [
      "Up to 5 team members",
      "Up to 10 active projects",
      "Basic project management",
      "People directory",
      "Email support",
    ],
  },
  {
    name: "Professional",
    description:
      "For growing firms that need advanced project tracking and team collaboration.",
    price: 149.0,
    currency: "USD",
    maxUsers: 25,
    maxProjects: null, // unlimited
    features: [
      "Up to 25 team members",
      "Unlimited projects",
      "Advanced Gantt scheduling",
      "Document management",
      "Time & utilization tracking",
      "Priority email support",
    ],
  },
  {
    name: "Enterprise",
    description:
      "Full-featured plan for large firms with complex workflows and compliance needs.",
    price: 299.0,
    currency: "USD",
    maxUsers: null, // unlimited
    maxProjects: null, // unlimited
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
  },
];

/**
 * Main seed function.
 * Upserts admin and pricing plans so the seed is safe to re-run.
 */
async function main(): Promise<void> {
  console.log("🌱 Starting database seed...");

  // ── Admin ──────────────────────────────────────────────────────────────────
  const hashedPassword = await bcrypt.hash(
    DEFAULT_ADMIN.password,
    SALT_ROUNDS
  );

  const admin = await prisma.admin.upsert({
    where: { email: DEFAULT_ADMIN.email },
    update: {},          // Do not overwrite if already exists (preserves password changes)
    create: {
      email: DEFAULT_ADMIN.email,
      password: hashedPassword,
      name: DEFAULT_ADMIN.name,
    },
  });

  console.log(`✅ Admin seeded: ${admin.email}`);

  // ── Pricing plans ──────────────────────────────────────────────────────────
  for (const plan of PRICING_PLANS) {
    const seededPlan = await prisma.pricingPlan.upsert({
      where: { name: plan.name },
      update: {},        // Do not overwrite admin edits made after initial seed
      create: {
        name: plan.name,
        description: plan.description,
        price: plan.price,
        currency: plan.currency,
        maxUsers: plan.maxUsers,
        maxProjects: plan.maxProjects,
        features: plan.features,
        isActive: true,
      },
    });
    console.log(`✅ Pricing plan seeded: ${seededPlan.name} ($${seededPlan.price}/mo)`);
  }

  // ── Default roles ──────────────────────────────────────────────────────────
  for (const role of DEFAULT_ROLES) {
    const seededRole = await prisma.role.upsert({
      where: { name: role.name },
      update: {},          // Do not overwrite description edits made after initial seed
      create: {
        name: role.name,
        description: role.description,
        isSystem: role.isSystem,
      },
    });
    console.log(`✅ Role seeded: ${seededRole.name}`);
  }

  console.log("✅ Seed complete.");
}

// ── Execute ────────────────────────────────────────────────────────────────────
main()
  .catch((error) => {
    console.error("❌ Seed failed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
