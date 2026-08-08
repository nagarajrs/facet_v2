# Technical Decisions — Archline

**Product:** Archline — Enterprise SaaS for Architectural Firms  
**Owner:** Xovo Systems  
**Last updated:** 2026-04-30 (ADR-022: role-based document permissions; supersedes ADR-017)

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
| `archline-frontend` | `node:20-alpine` | 3000 |
| `archline-tenant-app` | `node:20-alpine` | 3002 |
| `archline-backend`  | `node:20-alpine` | 3001 |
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
- The returned S3 URL is saved in the tenant record's `logo` field and also included in the login JWT payload for the tenant portal.
- The bucket, region, and account ID are environment variables; no values are hardcoded.

**Why no access keys?**
- IAM roles are the AWS-recommended approach for compute workloads — no credentials to rotate, leak, or store.
- The SDK resolves credentials transparently; no code change is needed when moving between ECS, EC2, or local development with configured AWS profiles.

**Local development override:**  
The backend checks for optional `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` env vars. If present, they are used explicitly (suitable for local Docker where no IAM role is available). If absent, the SDK falls back to the IAM task role. See ADR-019.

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
- `GET /documents/files/{id}/download` — backend generates a `GetObject` presigned URL (1-hour expiry) with `Content-Disposition: attachment`. Client fetches the file directly from S3.

**Preview flow:**
- `GET /documents/files/{id}/view` — backend generates a `GetObject` presigned URL (1-hour expiry) with `Content-Disposition: inline` and the correct `ResponseContentType`. Browser renders the file natively (PDF viewer, image). See ADR-020.

**Why presigned URLs over a proxy?**
- S3 handles bandwidth — containers stay small and predictably sized.
- Presigned URLs are scoped to a single object key and expire; they cannot be reused for arbitrary uploads.
- No secrets are exposed to the client — the URL contains a time-limited HMAC signature only.
- IAM task role authentication means the backend never stores or rotates S3 credentials.

**Tradeoffs:**
- Upload progress cannot be tracked server-side between step 1 and step 3. Files stuck in `UPLOADING` beyond a threshold (e.g. 30 minutes) can be identified and cleaned up by a scheduled job — not yet implemented.
- Both logos and project documents share a single S3 bucket (`AWS_S3_BUCKET`) with key-prefix separation (`logos/` vs `tenant-{slug}/`). A second bucket is not warranted at current scale.

---

## ADR-017 — Per-User, Per-Project Document Permissions *(superseded by ADR-022)*

**Original decision (2026-04-xx):** Boolean flags (`canView`, `canUpload`, `canDownload`) per `project_members` row.

**Superseded because:** The three-flag model did not support per-folder granularity, provided no inheritance mechanism, and required explicit per-user configuration for every member. As the number of project members and folder structures grew, the lack of inheritance and the binary on/off flags became a maintenance burden.

See **ADR-022** for the replacement design.

---

## ADR-022 — Role-Based, Folder-Level Document Permissions with Inheritance

**Decision:** Replace the per-user boolean flag model with a 4-level role-based permission system applied per folder (and optionally overridden per file), with hierarchical inheritance, bulk push-down, and a full audit trail.

**Context:**  
The prior `canView/canUpload/canDownload` flags on `project_members` had no concept of folders — access was all-or-nothing per project. Large projects with dozens of subfolders (drawings, MEP, structural, client deliverables) need different access for different roles: engineers get full access to their discipline folder, clients get view-only on approved drawings, consultants have no access to finance documents.

**Permission levels:**

| Level | Meaning |
|-------|---------|
| `NOT_SET` | Inherit from parent folder (the default) |
| `NONE` | Explicitly denied — no access to this folder/file |
| `VIEWER` | View folder tree, view file metadata, open inline preview |
| `FULL` | All VIEWER rights plus upload, download, delete, manage |

**Resolution rules:**
1. Start at the target folder/file; check `folder_role_permissions` / `file_role_permissions` for the user's role(s).
2. If `NOT_SET`, walk up `parentId` chain until a non-NOT_SET value is found, or the root is reached (→ `NONE`).
3. If a folder has `stopInheritance = true`, resolution stops there — child folders cannot inherit from further up.
4. If a user has multiple project roles, the most-permissive resolved level wins.
5. **Bypasses:** assigned Project Manager always gets FULL; tenant admin bypasses all checks.

**Rationale:**
- Role-based over user-based: one permission row per role covers all current and future users with that role — no per-user configuration required.
- Inheritance avoids the need to explicitly configure every subfolder. The `stopInheritance` flag creates a permission boundary where needed (e.g. a Finance folder that should not inherit from the project root).
- Push-down (`POST /folders/:id/push-down`) copies the current role's permission to all descendant folders atomically — useful for initial setup of a large folder tree.
- `project_members` keeps the role-based membership model (UNIQUE(projectId, userId, roleId)) — multiple roles per user on the same project are supported.

**Client invitation flow:**
- Clients are not created as regular employees; they are invited via `POST /projects/:id/clients/invite`.
- This creates a `tenant_users` record with `isActive = false, mustChangePassword = true` and a bcrypt-hashed temporary password, then sends an email with credentials.
- The client logs in with the temp password; the middleware reads `mustChangePassword` from the `tenant_user` cookie and hard-redirects to `/change-password` before allowing `/dashboard` access.
- On `POST /auth/complete-first-login`, the account is activated (`isActive = true, mustChangePassword = false`) and the invitation's `acceptedAt` is recorded.

**Audit trail:**
- Every permission mutation (SET, INHERITANCE_STOPPED, INHERITANCE_RESUMED, BULK_PUSH_DOWN) writes a row to `permission_audit_log` with before/after values, the entity path, and the actor.
- The audit log is queryable with filters (entityType, changeType, date range) and exportable as CSV or PDF (A4 landscape, pdfkit, cover page + paginated data table).
- Export uses `fetch()` with `Authorization` header from the frontend — tokens are never placed in query strings.

**New tables (per-tenant schema):**
- `folder_role_permissions` — (folderId, roleId) → permission level
- `file_role_permissions` — (fileId, roleId) → permission level
- `permission_audit_log` — immutable append-only log
- `client_invitations` — tracks invitation state and expiry

**Changes to existing tables:**
- `project_members` — `canView/canUpload/canDownload` columns removed; `roleId` column added; UNIQUE(projectId, userId, roleId)
- `project_folders` — `stopInheritance BOOLEAN NOT NULL DEFAULT false` column added
- `tenant_users` (public schema) — `mustChangePassword BOOLEAN NOT NULL DEFAULT false` column added

**Tradeoffs:**
- Resolution requires traversing the `parentId` chain (up to N hops for N levels of nesting). At typical folder depths (3–6 levels), this is fast. At very deep trees (20+ levels), an index on `parentId` keeps it sub-millisecond.
- The most-permissive-wins rule means a user with both a NONE-level role and a FULL-level role on the same project gets FULL access. This is intentional — if you assign a user to a role with FULL access, that role's rights override any lower-permission roles.
- Per-file overrides (`file_role_permissions`) allow exceptions (e.g. a specific version of a contract document visible only to certain roles) but add complexity. They are used sparingly; folder-level permissions cover the majority of use cases.

---

## ADR-017b — Document Approval Workflow State Machine

**Decision:** Document approval is modelled as a versioned state machine with named stages. Each version has a `workflowStatus` enum; the active `file_approval_request` tracks the request and its sequential `file_approval_steps`.

**DESIGN workflow:** `DRAFT → PENDING_PM → PENDING_SA → AWAITING_PM_ACTION → [PENDING_CONSULTANT →] PENDING_CLIENT → APPROVED`

**FINANCE workflow:** `DRAFT → PENDING_PM → PENDING_FM → APPROVED`

**Rationale:**
- Version-level workflow status (on `project_file_versions`) preserves the audit trail — older versions retain their final status forever.
- One active `file_approval_request` per file at a time; a new request cannot be started while one is active.
- External approvers (consultants, clients) do not need portal accounts — they receive a 64-char hex magic-link token (1-hour expiry) via SES email and respond at `GET/POST /public/review/:token`.
- Magic tokens are stored per step, not per request, so each stage generates a fresh token on each send.
- Cancellation returns the version to `DRAFT`, allowing a new request to be started. The cancelled request and all its steps remain in the DB for audit.

**Tradeoffs:**
- Finding a step by magic token requires scanning all tenant schemas (acceptable in dev; a central index table is the production solution — not yet implemented).
- The `AWAITING_PM_ACTION` status (after SA approval) exists because the PM must decide whether to route to a consultant or directly to the client — this decision cannot be pre-configured without knowing the project context.

---

## ADR-018 — AWS SSM Parameter Store for Secrets Injection into ECS

**Decision:** Production secrets (`DATABASE_URL`, `JWT_SECRET`) are stored in AWS SSM Parameter Store as `SecureString` values and injected into ECS containers at task start via the ECS `secrets` block. They do not appear in plaintext in the task definition or CloudWatch logs.

**Context:**  
The backend requires a database connection string (including password) and a JWT signing secret. Several storage options were considered: environment variables in plaintext, AWS Secrets Manager, and SSM Parameter Store.

**Rationale:**
- **SSM Parameter Store (SecureString)** is the natural fit for ECS secrets injection: the ECS agent fetches the value at task start, decrypts it with KMS, and presents it as an environment variable inside the container — with zero application code changes.
- **Cost:** SSM Standard tier is free; Secrets Manager charges per secret per month. For two secrets, SSM is the cheaper option.
- **Complexity:** SSM requires no SDK call in application code; the value arrives as a plain environment variable. Secrets Manager requires the application to call `GetSecretValue` at startup, adding latency and SDK complexity.
- **Rotation:** Neither secret is rotated automatically in the current setup. Both options support rotation equally well; SSM was chosen for simplicity.

**`DATABASE_URL` design:**  
The full PostgreSQL connection string — including the password — is stored as a single SSM SecureString (`/{name}/db/url`). The alternative (store host/user/dbname as plaintext, password as secret, combine in application code) would require the backend to be aware of the credential split. Storing the full URL keeps the application code simple: it reads one `DATABASE_URL` env var.

The Terraform resource constructs the URL at `apply` time from the RDS endpoint (which is not known until after RDS is created), so the SSM parameter must be created after the RDS instance — Terraform handles this automatically through its dependency graph.

**ECS execution role:**  
The ECS task execution role has `ssm:GetParameters` and `kms:Decrypt` permissions scoped to `/{name}/*`. The task role (runtime application permissions) does not need SSM access.

**Tradeoffs:**
- SSM SecureString values stored in Terraform state are marked `sensitive = true` but are still present in the state file. State must be stored in an encrypted backend (S3 + KMS or Terraform Cloud).
- If the database password is rotated, the SSM parameter must be updated and the ECS service must be re-deployed (new task starts pick up the new value).

---

## ADR-019 — Explicit AWS Credential Fallback for Local Development

**Decision:** The backend S3 (and SES/SNS) clients check for optional `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` environment variables. If both are present, they are passed explicitly to the SDK client. If absent, the SDK uses the default credential provider chain (IAM task role on ECS).

**Context:**  
In production on ECS Fargate, containers run with an IAM task role — no credentials needed anywhere. Locally, developers use Docker Compose, which provides no IAM role. A developer needs a way to authenticate to a real S3 bucket for testing without changing the production code path.

**Rationale:**
- The SDK's credential provider chain already supports explicit credentials — no additional library is needed.
- The check is a two-line conditional: `const credentials = KEY && SECRET ? { accessKeyId: KEY, secretAccessKey: SECRET } : undefined`. This does not affect the production path (where both vars are absent).
- Credentials are sourced from the root `.env` file, which Docker Compose reads. The root `.env` is git-ignored.

**Tradeoffs:**
- Developers must have a real S3 bucket and IAM user with appropriate permissions for local testing. LocalStack is a viable alternative but adds setup complexity.
- A developer who accidentally sets these env vars in a production deployment would override the IAM role — however, the ECS task definition does not include these vars, so this risk only exists if someone manually modifies the task definition.

---

## ADR-020 — Inline File Preview via `Content-Disposition: inline`

**Decision:** The `/view` presigned URL endpoint uses `Content-Disposition: inline` with the correct `ResponseContentType`. This instructs the browser to render the file natively (PDF viewer, image) in a new tab instead of triggering a download.

**Context:**  
The initial document implementation only provided download URLs (`Content-Disposition: attachment`). Users requested the ability to view PDFs and images directly in the browser without downloading them first.

**Rationale:**
- S3 presigned `GetObject` URLs support `ResponseContentDisposition` and `ResponseContentType` override parameters. No server-side streaming or proxy is required.
- `Content-Disposition: inline; filename="<name>"` tells the browser to render the content if it knows how (PDF, PNG, JPEG, etc.). File types the browser cannot render (DOCX, DWG) will fall back to a download prompt — acceptable behaviour.
- A separate `/view` endpoint (requiring only `canView`) is correct: users who can see a file's name and metadata should be able to view the file's contents. Downloading (saving to disk) is a stricter action requiring `canDownload`.
- The URL expires in 1 hour — the same as download URLs.

**Tradeoffs:**
- Browser-native PDF rendering quality varies by browser. Chrome and Firefox have capable built-in PDF viewers; Safari is less reliable for complex PDFs.
- File types without native browser support (DOCX, DWG, DXF) open a save dialog even with `inline` — the user experience is identical to download for these types.
- Preview URLs cannot be restricted from saving — a user who can see a PDF in the browser can technically save it via the browser's print/save function. This is an acceptable limitation: `canView` grants the right to see the content, and preventing saving at the browser level is not feasible.

---

## ADR-021 — AWS Cloud Map for Internal Service Discovery (SSR → Backend)

**Decision:** The backend ECS service is registered in an AWS Cloud Map private DNS namespace. Next.js server-side rendering in the tenant portal calls the backend via the Cloud Map DNS name (`http://backend.{name}.local:3001`) instead of going through the public internet or the ALB.

**Context:**  
Next.js App Router supports both client-side API calls (from the browser) and server-side API calls (from React Server Components or `getServerSideProps` running inside the ECS container). Client-side calls must use `NEXT_PUBLIC_API_URL` (the public ALB domain). Server-side calls should not leave the VPC — traversing the internet adds latency, egress cost, and NAT Gateway traffic.

**Rationale:**
- **Cloud Map private DNS** creates a DNS record in a VPC-scoped namespace (`backend.{name}.local`). The ECS service updates the record automatically as tasks start and stop (health-checked via the task's own health check).
- The tenant container resolves `BACKEND_URL=http://backend.{name}.local:3001` at runtime. No hardcoded IP addresses, no service discovery polling in application code.
- Traffic stays entirely within the private subnets — no NAT Gateway, no internet round-trip, no ALB listener rule needed for internal calls.
- **Cost:** Cloud Map private DNS namespaces are charged per namespace and per query. For an internal-only namespace with one service, this is minimal.

**Tradeoffs:**
- Cloud Map DNS TTL is 10 seconds — during a rolling deployment, old tasks drain and new tasks register. The 10-second TTL means the tenant app may briefly route to a draining task. ECS's `deregistration_delay = 30` on the target group ensures the task has time to finish in-flight requests before being deregistered. Cloud Map health checking uses a `failure_threshold = 1` to deregister unhealthy tasks quickly.
- Developers running locally do not use Cloud Map. The local `BACKEND_URL` points to `http://backend:3001` (Docker Compose service name) or `http://localhost:3001` (direct). This is a different value from production — the distinction is intentional and expected.
