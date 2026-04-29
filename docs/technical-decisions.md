# Technical Decisions — Facet v2

**Product:** Facet v2 — Enterprise SaaS for Architectural Firms  
**Owner:** Xovo Systems  
**Last updated:** 2026-04-29 (ADR-015–017: document store, S3 presigned URLs, per-project access control)

---

## ADR-001 — Tech Stack Selection

**Decision:** Next.js 15 (frontend + tenant app) + Node.js/Express (backend) + PostgreSQL + Drizzle ORM

**Context:**  
We evaluated a full Next.js monolith (API routes inside the frontend container) versus a separate frontend + backend. The containerised requirement (one container per tier) made the separation mandatory.

**Rationale:**
- **Next.js 15 (App Router)** — Server-side rendering, file-based routing, and excellent TypeScript support. Chosen over plain React/Vite for middleware-based route protection at the edge.
- **Express** — Minimal, well-understood, and production-proven for REST APIs. No need for the overhead of NestJS for the current feature set.
- **Drizzle ORM** — SQL-first, no query engine sidecar, native support for `pgSchema()` (required for per-tenant schema isolation in the tenant portal). See ADR-011.
- **PostgreSQL** — ACID-compliant, excellent JSON support (`jsonb` for plan features), and directly maps to AWS RDS.
- **Tailwind CSS (custom components)** — Chosen over shadcn/ui to avoid the CLI install step in CI and to keep full visual control. No external font CDN requests.

**Tradeoffs:**
- Separate frontend/backend means CORS must be configured correctly for both `FRONTEND_URL` and `TENANT_APP_URL`.
- `NEXT_PUBLIC_*` environment variables are inlined at build time — both frontend images must be rebuilt when the API URL changes.

---

## ADR-002 — Authentication Strategy

**Decision:** Local JWT (bcrypt + jsonwebtoken) for the admin console; email-domain-based JWT for the tenant portal; SSO planned for admin console.

**Context:**  
The admin console is used exclusively by Xovo Systems staff. The tenant portal is used by architectural firm employees, identified by their corporate email domain.

**Rationale:**
- JWT stored in a browser cookie (JavaScript-accessible, not httpOnly) allows Next.js middleware to read it server-side for route protection.
- `bcrypt` with 10 salt rounds is the industry standard for password hashing — used for both admin and tenant user passwords.
- A deliberately vague "Invalid credentials" error prevents user enumeration attacks on both portals.
- Separate `JWT_SECRET` and `TENANT_JWT_SECRET` environment variables ensure admin tokens cannot be used on tenant portal routes and vice versa.
- The service layer is designed so the admin SSO migration changes only 3 files (see `docs/sso-migration.md`).

**Future state:**  
OAuth 2.0 / OIDC via Xovo Systems Microsoft Entra ID (Azure AD) for the admin console. See `docs/sso-migration.md`.

---

## ADR-003 — Multi-Tenancy Architecture

**Decision:** Shared database for platform data; dedicated PostgreSQL schema per tenant for tenant-scoped data.

**Context:**  
Three common multi-tenancy patterns: shared DB with tenant ID column, schema-per-tenant, DB-per-tenant.

**Rationale:**
- **Platform data** (admins, tenants, pricing plans, roles, tenant users) remains in the `public` schema with a `tenantId` foreign key where applicable. This is the simplest model for cross-tenant platform operations (e.g. listing all tenants in the admin console).
- **Tenant-scoped data** (projects, tasks, phases) uses schema-per-tenant (`tenant_{slug}` in PostgreSQL). Each architectural firm's operational data is fully isolated at the database level — a query to `tenant_argofacade.projects` cannot accidentally return data from `tenant_acme.projects`.
- Schema-per-tenant is enabled by Drizzle's `pgSchema()` API, which lets the same TypeScript table definitions be instantiated against any named schema at query time.
- DB-per-tenant was rejected as operationally prohibitive for a SaaS product with many small-to-medium tenants.

**Risk mitigation:**
- All tenant schema provisioning happens inside a database transaction alongside the tenant record creation — no orphaned schemas.
- Each tenant schema contains only that tenant's data; there is no application-layer trust required for isolation.

---

## ADR-004 — Container Architecture

**Decision:** Three containers (admin frontend, tenant app, backend) + AWS RDS for the database.

| Container | Image base | Port |
|-----------|------------|------|
| `facet-frontend` | `node:20-alpine` | 3000 |
| `facet-tenant-app` | `node:20-alpine` | 3002 |
| `facet-backend`  | `node:20-alpine` | 3001 |
| Database | AWS RDS PostgreSQL 16 | 5432 |

**Rationale:**
- Independent scaling: each container can be scaled horizontally without coupling to the others.
- Separation of concerns: admin UI and tenant UI can be deployed and updated independently.
- A single backend serves both frontends — no API duplication.
- RDS handles backup, failover, and patching — no database container in production.

**Local development:**  
`docker-compose.yml` includes a `postgres:16-alpine` service that mirrors the RDS configuration. Local and production schemas are kept in sync via Drizzle migrations (plain SQL committed to version control).

---

## ADR-005 — Pricing Plan Features as JSON

**Decision:** Store plan features as a `jsonb` array in PostgreSQL, not a separate join table.

**Rationale:**
- Features are a simple ordered list of strings. A join table adds schema complexity with no query benefit.
- `jsonb` in PostgreSQL is indexed and queryable; we do not currently need to filter or group by individual feature strings.
- Drizzle's `json()` column type maps directly to `jsonb`.

**Tradeoff:** Adding feature-level metadata (e.g. `enabled: boolean`) in the future would require a schema change. For now, the simplicity wins.

---

## ADR-006 — API Response Envelope

**Decision:** All responses use a consistent envelope:

```json
// Success
{ "success": true, "data": {}, "message": "string" }

// Error
{ "success": false, "error": { "code": "MACHINE_CODE", "message": "Human message" } }
```

**Rationale:**
- Consistent shape means the frontend can destructure responses without per-endpoint defensive code.
- Machine-readable error codes (`code`) allow the frontend to handle specific errors (e.g. `EMAIL_IN_USE` → show inline error) separately from generic ones.
- Both the admin console API and the tenant portal API use the same envelope format.

---

## ADR-007 — Soft-Delete for Pricing Plans

**Decision:** Pricing plans are deactivated (soft-deleted) rather than hard-deleted when tenants are subscribed.

**Rationale:**
- Hard-deleting a plan with active subscribers would break foreign key constraints and lose pricing history.
- A `PATCH /pricing/:id/deactivate` endpoint sets `isActive = false`.
- Hard-delete (`DELETE /pricing/:id`) is only allowed when `_count.tenants === 0`.

---

## ADR-008 — Slug Generation for Tenants

**Decision:** Slugs are auto-generated from firm names with numeric suffix de-duplication.

**Example:** "Acme Architects" → `acme-architects`, with a second identical firm becoming `acme-architects-2`.

**Rationale:**
- Slugs are used as the PostgreSQL schema name for per-tenant data isolation (`tenant_acme-architects`).
- Auto-generation reduces friction at onboarding.
- The slug is distinct from the domain: the domain identifies the tenant at login; the slug names the PostgreSQL schema.

---

## ADR-009 — Tenant Logo Storage via AWS S3 with IAM Role Authentication

**Decision:** Tenant logos are stored in AWS S3. Authentication uses the IAM role attached to the container — no access keys are stored anywhere.

**Context:**  
Tenants (architectural firms) need a logo for branding. Admins can either upload a file or provide an external URL. Uploaded files must be stored durably and served publicly.

**Approach:**
- The backend exposes `POST /api/upload/logo` (multipart/form-data, max 5 MB, images only).
- Multer holds the uploaded bytes in memory (no disk I/O inside the container).
- The AWS SDK v3 `S3Client` is initialised without credentials — it uses the **default credential provider chain**, which automatically picks up the IAM task role on ECS or the instance profile on EC2.
- Files are stored under `tenants/logos/{uuid}.{ext}` in the configured S3 bucket.
- The returned S3 URL is saved in the tenant record's `logo` field and also included in the login JWT payload for the tenant portal (so branding is available immediately after login without an extra API call).
- The bucket, region, and account ID are environment variables; no values are hardcoded.

**Why no access keys?**
- IAM roles are the AWS-recommended approach for compute workloads — no credentials to rotate, leak, or store.
- The SDK resolves credentials transparently; no code change is needed when moving between ECS, EC2, or local development with configured AWS profiles.

**Tradeoffs:**
- Local development requires either a real S3 bucket with a developer IAM user profile, or a local S3 mock (e.g. LocalStack).
- The bucket must have a policy allowing `s3:GetObject` to `*` (or use CloudFront) for logos to be publicly accessible via URL.

---

## ADR-010 — Tenant Users, Domain Uniqueness, and Roles

**Decision:**
- When a tenant is created, an initial admin user (`TenantUser`) is created in the same database transaction.
- `domain` is a required, **unique** field on every tenant — enforced at both the DB level (`.unique()` constraint) and the service layer (pre-flight check before the transaction).
- Roles are a standalone model managed by Xovo Systems admins; tenant admins will assign them to their staff in a future tenant portal milestone.

**Tenant Users (`tenant_users` table, `public` schema):**
- Linked to a tenant via `tenantId` (CASCADE delete — removing a tenant removes all their users).
- Email is unique per tenant (same email can exist across different tenants).
- Password is bcrypt-hashed with 10 salt rounds; plain text is never stored.
- `isAdmin = true` marks the primary admin created at onboarding.
- The transaction pattern ensures no orphaned tenants (tenant + admin user created atomically or not at all).
- The Xovo Systems admin console can update the tenant admin's name, email, and password via `PUT /api/tenants/:id` with an `adminUser` block.

**Domain uniqueness:**
- Domain is the primary identifier used for email-domain-based tenant resolution in the tenant portal (see ADR-012).
- Uniqueness is enforced at two levels: a pre-flight `select` in `tenantService` (returns a friendly `DOMAIN_IN_USE` error) and the database constraint (safety net).
- The uniqueness check on update excludes the tenant being updated (`WHERE domain = ? AND id != ?`).

**Roles (`roles` table, `public` schema):**
- System roles (`isSystem = true`) are seeded: Tenant Admin, HR Manager, Project Manager, Architect, Viewer.
- System roles cannot be deleted via the API (403 SYSTEM_ROLE_PROTECTED).
- Admins can add custom roles via the admin console.
- `tenant_users.roleId` is a nullable FK to `roles.id` — assigned by tenant admins or HR Managers via the Employee Masters page.
- The role name is resolved at login (LEFT JOIN with `roles`) and embedded in the JWT payload (`roleName`), so backend middleware can gate actions without a DB lookup per request.

---

## ADR-011 — Drizzle ORM Replaces Prisma (Platform Layer)

**Decision:** Migrate from Prisma to Drizzle ORM across the entire backend. A single ORM manages both the platform schema (`public`) and the per-tenant schemas (`tenant_{slug}`).

**Context:**  
When designing the tenant portal architecture, schema-per-tenant isolation was chosen for the tenant data layer (projects, people, phases). Prisma has no native support for dynamic schema routing — `pgSchema()` is a first-class Drizzle feature. Running two ORMs (Prisma for platform, Drizzle for tenant data) was considered and rejected as an unnecessary complexity split.

**Rationale:**
- **Drizzle's `pgSchema()`** is the primary driver — it allows defining table shapes once and instantiating them per tenant schema at query time, with full TypeScript type safety. Prisma cannot do this without complex workarounds.
- **No query engine sidecar** — Prisma ships a Rust binary that runs inside the container. Drizzle talks directly to `pg` (node-postgres), resulting in a lighter Docker image and faster cold starts.
- **SQL-first queries** — Drizzle queries read like SQL, making it easier to reason about what hits the database and optimise when needed.
- **Migration files are plain SQL** — versioned, auditable, and runnable against any specific schema. Prisma's migration format is proprietary and only operates against a single schema.
- **Single clean stack** — one ORM for the entire project prevents the cognitive overhead of maintaining two ORMs with different APIs, migration tools, and mental models.

**Migration approach:**
- Platform tables (admins, tenants, pricing_plans, tenant_users, roles) remain in the `public` schema.
- Drizzle's relational query API (`db.query.*`) is used for queries requiring relations (equivalent to Prisma's `include`).
- Drizzle's core API (`db.select().from().where()`) is used for aggregates, counts, and transaction bodies.
- Migration files live in `backend/drizzle/migrations/` and are committed to version control. `drizzle-kit migrate` applies them on container startup.
- `crypto.randomUUID()` (Node 20 built-in) replaces Prisma's CUID generation — no extra dependency.
- `$onUpdateFn(() => new Date())` on `updatedAt` columns replaces Prisma's `@updatedAt`.

**Tradeoffs:**
- Drizzle Studio is less mature than Prisma Studio for visual DB browsing — minor concern for a dev tool.
- `drizzle-kit generate` must be run manually when the schema changes (committed to repo) — the same discipline required by any SQL-based migration tool.
- Migration to Drizzle required rewriting all service files and the database client — bounded cost since Milestone 1 was the right time to standardise before the tenant portal was built.

---

## ADR-012 — Email-Domain-Based Tenant Identification (Single Tenant-App Deployment)

**Decision:** The tenant portal (`tenant-app`) is a single shared deployment serving all tenants. The active tenant is identified by extracting the domain from the user's login email (e.g. `admin@argofacade.com` → `argofacade.com`), then looking up the tenant whose `domain` column matches.

**Context:**  
The original design used a `NEXT_PUBLIC_TENANT_SLUG` environment variable set per deployment. This required a separate `tenant-app` container instance for every tenant — operationally untenable at scale.

**Rationale:**
- A single deployment is the standard SaaS model — one container serves all tenants, tenants are resolved at runtime from the request, not at build time.
- Using the email domain as the identifier is natural and frictionless: users type their work email and the system resolves their organisation automatically, with no tenant-selection UI required.
- The `domain` column on `tenants` is UNIQUE (see ADR-010), so the lookup is always unambiguous.
- Branding (logo, primary color) is resolved at login and stored in a browser cookie — no per-request branding fetches needed on the dashboard.
- A pre-login branding endpoint (`GET /api/tenant/config/by-domain/:domain`) is called on email `onBlur` so the login page itself shows the tenant's branding before the user clicks Sign In.

**Implementation:**
1. User types email → `onBlur` extracts domain → `GET /tenant/config/by-domain/:domain` → apply `logo` and `colorCode` to the UI.
2. User submits login → `POST /tenant/auth/login` with `{ email, password }` (no slug) → backend extracts domain from email, finds tenant, finds user in `tenant_{slug}` schema → returns `{ token, user, tenant: { name, slug, logo, colorCode } }`.
3. Token + user + tenant config stored in browser cookies (8-hour expiry).
4. `TenantContext` reads tenant config cookie on mount (client-side `useEffect`) → applies CSS variable `--color-primary` → dashboard uses tenant branding without any additional API call.

**Tradeoffs:**
- Users whose email domain does not match any tenant's `domain` get "Invalid credentials" — a confusing error if the domain was typed wrongly. Mitigated by the pre-login branding fetch (if branding loads, the domain is valid).
- Domain lookup is exact-match only — a user at `admin@mail.argofacade.com` would not match `argofacade.com`. Tenants must register the exact email domain their users log in from.

---

## ADR-013 — Per-Tenant PostgreSQL Schemas for Tenant Data

**Decision:** Each tenant's operational data (projects, tasks, phases, and future entities) is stored in a dedicated PostgreSQL schema named `tenant_{slug}`. Drizzle's `pgSchema()` API is used to query these schemas with full TypeScript type safety.

**Context:**  
When the tenant portal was designed, we evaluated three options for storing tenant-scoped data:
1. Add a `tenant_id` column to every table in the `public` schema (same approach as ADR-003 platform data).
2. Separate schema per tenant within the same PostgreSQL instance.
3. Separate database per tenant.

**Rationale:**
- **Option 1 (shared table + tenant_id)** was rejected because it requires every query to include a `WHERE tenant_id = ?` clause and relies entirely on application-layer correctness for isolation. A single missing filter exposes all tenants' data.
- **Option 2 (schema-per-tenant)** provides database-level isolation without the operational overhead of separate instances. Cross-tenant queries are structurally impossible (schemas are separate namespaces). This is the chosen approach.
- **Option 3 (DB-per-tenant)** is correct for very high-value or regulated tenants but is operationally expensive at SaaS scale (N RDS instances, N connection pools, N backup policies).
- **Drizzle's `pgSchema()`** makes option 2 implementation-clean: `const tenantSchema = pgSchema("tenant_argofacade")` returns typed table references that Drizzle translates to fully-qualified SQL (`tenant_argofacade.projects`).

**Implementation:**
- `backend/src/db/tenantSchema.ts` exports a `getTenantTables(slug)` helper that returns typed Drizzle table references (`projects`, `tasks`) for the given tenant's schema.
- On tenant creation, `provisionTenantSchema(slug)` runs `CREATE SCHEMA IF NOT EXISTS` + `CREATE TABLE IF NOT EXISTS` for all tenant tables inside the provisioning transaction.
- `provisionAllTenantSchemas()` iterates all tenants and re-runs provisioning (fully idempotent via `IF NOT EXISTS`) — called from `seed.ts` on every container startup. This is how new tables (e.g. `tasks`) are added to existing tenant schemas without a separate migration step.
- Current tenant-scoped tables: `projects`, `tasks`, `project_folders`, `project_files`, `project_members`. Future tables (phases, etc.) will follow the same pattern.

**Tradeoffs:**
- Running migrations against all tenant schemas grows linearly with tenant count — mitigated by the idempotent `provisionAllTenantSchemas()` approach in the seed, which runs automatically on startup.
- Schema count in PostgreSQL is not a performance concern at the scale of hundreds of tenants (PostgreSQL supports thousands of schemas per database).

---

## ADR-014 — RBAC Middleware Pattern (Tenant Portal)

**Decision:** Role-based access control in the tenant portal is enforced via composable Express middleware functions applied per-route, using the `roleName` claim embedded in the JWT at login time.

**Context:**  
The tenant portal has three tiers of protected actions: admin-only (create projects), admin-or-HR (manage employees), and admin-or-PM (manage tasks). A single `requireTenantAuth` middleware already sets `req.tenantUser`. Further role checks must not require a DB lookup per request.

**Rationale:**
- Embedding `roleName` in the JWT (resolved via LEFT JOIN at login) means every subsequent request can enforce RBAC statelessly — no round-trip to the `roles` table.
- Middleware composition keeps route files readable: `router.post("/tasks", tenantAuth, adminOrPM, validators, handler)` — the access policy is explicit at the route definition.
- Three middleware functions cover all current use cases:
  - `requireTenantAdmin` — `isAdmin === true` only
  - `requireAdminOrHR` — `isAdmin || roleName === "HR Manager"`
  - `requireAdminOrPM` — `isAdmin || roleName === "Project Manager"`
- Frontend mirrors these checks via helper functions (`canCreateProjects`, `canManageEmployees`, `canManageTasks`) read from the stored user cookie — used purely for hiding/showing UI elements. The backend is the authoritative enforcement point.

**Tradeoffs:**
- `roleName` in the JWT is a snapshot at login time. If a user's role is changed while they are logged in, the change is not reflected until their next login (8-hour JWT expiry). Acceptable for the current feature set; a short-lived token + refresh pattern would mitigate this if needed.
- Adding new role-gated actions requires a new middleware function or extending an existing one — minor maintenance cost for clear, auditable access control.

---

## ADR-015 — Template-Based Document Store

**Decision:** Project document storage uses a template system: Xovo Systems admins define reusable folder structures ("templates") that tenants can apply when starting a project. Tenant admins can also create tenant-private templates.

**Context:**  
Architectural firms follow predictable documentation workflows (structural drawings, MEP, client deliverables, etc.). Rather than each project starting with an empty document store, teams should be able to seed a standard folder hierarchy instantly.

**Rationale:**
- **Platform templates** (`tenantId = null`) are managed by Xovo Systems in the admin console and are visible to all tenants — analogous to system roles.
- **Tenant-private templates** (`tenantId = <id>`) allow firms to encode their own conventions without Xovo Systems involvement.
- The folder tree is stored as a flat list of `template_folders` rows with a `parentId` self-reference (no recursive FK). Trees are reconstructed in memory using a map-based `buildTree()` function on the server before returning. This avoids recursive SQL queries and keeps the table simple.
- When a tenant creates a project folder with `templateId`, the backend walks the template tree and bulk-inserts matching `project_folders` rows in the tenant's schema — one operation, instant scaffold.

**Tradeoffs:**
- Template edits do not retroactively update existing project folders — this is intentional (projects in flight should not be disrupted). Templates are a one-time scaffold, not a live link.
- The `parentId` self-reference without a DB FK means orphan detection relies on the service layer; acceptable given the controlled mutation surface (only add-child / rename / delete through the API).

---

## ADR-016 — S3 Presigned URLs for Direct Client Upload and Download

**Decision:** File uploads and downloads bypass the backend container. The backend issues presigned S3 URLs; the client talks to S3 directly.

**Context:**  
Architectural project documents (drawings, PDFs, specs) can be tens to hundreds of megabytes. Routing file bytes through the backend container adds latency, wastes container memory and CPU, and creates a bottleneck when multiple users upload simultaneously.

**Upload flow (two steps):**
1. `POST /documents/files/upload` — client sends file metadata (name, mimeType, sizeBytes, folderId). Backend creates a `ProjectFile` record in `UPLOADING` status, generates a `PutObject` presigned URL (15-minute expiry), and returns both.
2. Client PUTs file bytes directly to S3 using the presigned URL.
3. `POST /documents/files/{id}/confirm` — client signals success. Backend moves the record to `AVAILABLE` and sets `uploadedAt`.

**Download flow:**
- `GET /documents/files/{id}/download` — backend generates a `GetObject` presigned URL (1-hour expiry). Client fetches the file directly from S3.

**Why presigned URLs over a proxy?**
- S3 handles bandwidth — containers stay small and predictably sized.
- Presigned URLs are scoped to a single object key and expire; they cannot be reused for arbitrary uploads.
- No secrets are exposed to the client — the URL contains a time-limited HMAC signature only.
- IAM task role authentication means the backend never stores or rotates S3 credentials.

**Tradeoffs:**
- Upload progress cannot be tracked server-side between step 1 and step 3. Files stuck in `UPLOADING` beyond a threshold (e.g. 30 minutes) can be identified and cleaned up by a scheduled job — not yet implemented.
- The 15-minute upload window is generous for large files on normal connections; it could be shortened for security-sensitive deployments.
- Both logos and project documents share a single S3 bucket (`AWS_S3_BUCKET`) with key-prefix separation (`logos/` vs `tenant-{slug}/`). A second bucket is not warranted at current scale.

---

## ADR-017 — Per-User, Per-Project Document Permissions

**Decision:** Document access is controlled by a `project_members` table in each tenant's schema, with three boolean flags per record: `canView`, `canUpload`, `canDownload`.

**Context:**  
Not all project participants should have equal document access. An architect may need upload and download rights; a client liaison may only need to view the folder tree. Blanket role-based access (PM = all rights) would be too coarse.

**Rationale:**
- Three orthogonal flags map cleanly to the three user actions (browse tree/metadata, PUT a file, GET a file via presigned URL).
- The permission check is a simple DB row lookup per API call — fast, auditable, and easy to change without a JWT re-issue.
- Tenant admins and the project's assigned PM always have implicit full access (enforced in the service layer), so they do not need a `project_members` row.
- Permissions are managed by admins or PMs via `POST/PUT/DELETE /projects/{id}/members` — the same RBAC middleware gate used for project and task mutations.

**Tradeoffs:**
- Fine-grained flags require a `project_members` row per user per project. At hundreds of projects and dozens of members each, this table may become large — mitigated by indexing on `(projectId, userId)`.
- `canUpload = true` also implicitly grants delete rights (deleting a file you uploaded is a natural expectation). This is documented in the API but not split into a separate flag — acceptable for the current use case.
