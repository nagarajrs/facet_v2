# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

---

## What This Is

**Archline** — a multi-tenant SaaS platform for architectural firms, built by Xovo Systems. Three independently deployable services share one PostgreSQL database:

| Service | Dir | Port | Purpose |
|---------|-----|------|---------|
| Backend API | `backend/` | 3001 | Express + Drizzle ORM REST API |
| Admin Console | `frontend/` | 3000 | Internal Xovo Systems tool (tenant onboarding, pricing, roles) |
| Tenant Portal | `tenant-app/` | 3002 | Architectural firm staff portal (projects, employees, documents) |

---

## Development Commands

### Start everything (Docker — recommended)

```bash
docker compose up --build
```

On first start, migrations and seed data run automatically inside the backend container. To fully reset the database:

```bash
docker compose down -v
docker compose up --build
```

### Run individual services outside Docker

```bash
# Backend (from backend/)
npm run dev           # ts-node-dev hot-reload
npm run build         # compile TypeScript to dist/

# Admin Console (from frontend/)
npm run dev           # Next.js dev server (port 3000)
npm run type-check    # tsc no-emit check
npm run lint          # ESLint

# Tenant Portal (from tenant-app/)
npm run dev           # Next.js dev server (port 3002)
npm run type-check
npm run lint
```

### Database (run from `backend/`)

```bash
npm run db:generate   # diff schema.ts → new SQL migration in drizzle/migrations/
npm run db:migrate    # apply pending migrations
npm run db:studio     # Drizzle Studio visual browser
npm run db:seed       # re-run seed (idempotent — safe to run multiple times)
```

**Migration files in `drizzle/migrations/` must be committed.** They auto-apply on container startup and production deployment.

### Default local credentials

- Admin console: `admin@xovosystems.com` / `Admin@Xovo2024!`
- API docs: `http://localhost:3001/api/docs`

---

## Architecture

### Multi-tenancy model

- **Platform tables** (admins, tenants, pricing\_plans, roles, tenant\_users, templates) live in the PostgreSQL `public` schema — defined in `backend/src/db/schema.ts`.
- **Tenant-scoped tables** (projects, tasks, employees, documents, permissions, audit log) live in a dedicated `tenant_{slug}` schema per firm — defined in `backend/src/db/tenantSchema.ts`.
- `getTenantTables(slug)` instantiates the same TypeScript table definitions against the correct schema at query time (Drizzle `pgSchema()`).
- Schema provisioning happens in `tenantProvisioningService.ts` — all DDL uses `IF NOT EXISTS`, so it is safe to call on both new and existing tenants.

### Auth flow

Two independent JWT guards:
- Admin routes: `middleware/auth.ts` — sets `req.admin`
- Tenant routes: `middleware/tenantAuth.ts` — sets `req.tenantUser`

Tenant identification at login: the domain portion of the user's email (e.g. `argofacade.com` from `admin@argofacade.com`) is matched against the `domain` column of the `tenants` table. No per-tenant deployment or URL slug is required.

Role-based guards (`requireAdminOrPM`, `requireAdminOrHR`) are applied per-route after `requireTenantAuth`.

### Document permission model

Four levels: `NOT_SET → NONE → VIEWER → FULL`
- `NOT_SET` inherits from the parent folder unless `stopInheritance = true` on the folder, in which case it resolves to `NONE`.
- A user with multiple project roles receives the most-permissive effective permission: `FULL > VIEWER > NONE`.
- The PM assigned to a project always bypasses permission checks (effective FULL).
- Core logic lives in `backend/src/services/permissionService.ts`.

### Document approval workflow

Two state machines (`DocumentType`: `DESIGN` | `FINANCE`) with stages: `PM → SA → FM → CONSULTANT → CLIENT`. External reviewers (consultants, clients) receive magic-link emails with time-limited tokens. Logic is in `approvalService.ts` and `clientInviteService.ts`.

### Request flow

```
Next.js Edge Middleware (JWT cookie check)
  → Next.js page / Server Component
    → fetch to Express API (Authorization: Bearer <token>)
      → requireAuth / requireTenantAuth
        → route handler (routes/)
          → controller (controllers/)
            → service (services/)
              → Drizzle query (db/schema.ts or db/tenantSchema.ts)
```

### S3 integration

Files are never proxied through the backend. The backend issues presigned URLs; the browser uploads/downloads directly to S3. See `s3Service.ts`. In production, ECS uses the IAM task role — no credentials in the environment.

### Infrastructure

`terraform/` provisions the full AWS stack: ECS Fargate (3 services) + RDS PostgreSQL 16 + ALB (host-based routing) + ECR + S3 + SSM (secrets) + CloudWatch. See `terraform/README.md` for deployment.

---

## Key Design Decisions (ADRs)

- **No shadcn/ui** — Tailwind with fully custom components. No external font CDN requests.
- **`NEXT_PUBLIC_*` vars are build-time inlined** — rebuild both Next.js images when the API URL changes.
- **Separate `JWT_SECRET` / `TENANT_JWT_SECRET`** — admin tokens cannot be used on tenant routes.
- **Drizzle migrations are committed SQL files** — `db:generate` diffs `schema.ts` and emits a new file; `db:migrate` applies it. Never edit migration files after they have been applied.
- **Tenant schema provisioning is idempotent** — `provisionTenantSchema(slug)` can be called on existing tenants (e.g. for schema version upgrades) without side effects.

Full ADR log: `docs/technical-decisions.md`
