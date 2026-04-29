# Technical Decisions — Facet v2

**Product:** Facet v2 — Enterprise SaaS for Architectural Firms  
**Owner:** Xovo Systems  
**Last updated:** 2026-04-28 (ADR-009: S3 logo storage; ADR-010: Tenant Users & Roles)

---

## ADR-001 — Tech Stack Selection

**Decision:** Next.js 15 (frontend) + Node.js/Express (backend) + PostgreSQL + Prisma

**Context:**  
We evaluated a full Next.js monolith (API routes inside the frontend container) versus a separate frontend + backend. The containerised requirement (one container per tier) made the separation mandatory.

**Rationale:**
- **Next.js 15 (App Router)** — Server-side rendering, file-based routing, and excellent TypeScript support. Chosen over plain React/Vite for middleware-based route protection at the edge.
- **Express** — Minimal, well-understood, and production-proven for REST APIs. No need for the overhead of NestJS for the current feature set.
- **Prisma ORM** — Strong TypeScript types generated from the schema, auto-migrations, and straightforward RDS compatibility. Raw SQL was ruled out due to migration management overhead.
- **PostgreSQL** — ACID-compliant, excellent JSON support (`jsonb` for plan features), and directly maps to AWS RDS.
- **Tailwind CSS (custom components)** — Chosen over shadcn/ui to avoid the CLI install step in CI and to keep full visual control. No external font CDN requests.

**Tradeoffs:**
- Separate frontend/backend means CORS must be configured correctly.
- `NEXT_PUBLIC_*` environment variables are inlined at build time — the frontend image must be rebuilt when the API URL changes.

---

## ADR-002 — Authentication Strategy

**Decision:** Local JWT (bcrypt + jsonwebtoken) for the admin console; SSO planned.

**Context:**  
The admin console is used exclusively by Xovo Systems staff. A proper SSO flow requires coordination with the Xovo Systems IdP, which is not yet configured.

**Rationale:**
- JWT stored in a browser cookie (JavaScript-accessible, not httpOnly) allows Next.js middleware to read it server-side for route protection.
- `bcrypt` with 10 salt rounds is the industry standard for password hashing.
- A deliberately vague "Invalid credentials" error prevents user enumeration attacks.
- The service layer is designed so the SSO migration changes only 3 files (see `docs/sso-migration.md`).

**Future state:**  
OAuth 2.0 / OIDC via Xovo Systems Microsoft Entra ID (Azure AD). See `docs/sso-migration.md`.

---

## ADR-003 — Multi-Tenancy Architecture

**Decision:** Shared database, tenant-isolated by `tenantId` foreign key.

**Context:**  
Three common multi-tenancy patterns: shared DB, schema-per-tenant, DB-per-tenant.

**Rationale:**
- **Shared DB with tenant ID** chosen for the initial release. Simplest operational model — one RDS instance, one set of migrations to apply.
- Schema-per-tenant and DB-per-tenant will be revisited if regulatory (data residency) or performance requirements demand it.
- Every future tenant-scoped table will include a `tenant_id` column and a database-level index.

**Risk mitigation:**  
Row-level security (RLS) in PostgreSQL can be enabled per-table to provide DB-level enforcement of tenant isolation without application-layer trust.

---

## ADR-004 — Container Architecture

**Decision:** Two containers (frontend, backend) + AWS RDS for the database.

| Container | Image base | Port |
|-----------|------------|------|
| `facet-frontend` | `node:20-alpine` | 3000 |
| `facet-backend`  | `node:20-alpine` | 3001 |
| Database | AWS RDS PostgreSQL 16 | 5432 |

**Rationale:**
- Independent scaling: frontend and backend can be scaled horizontally without coupling.
- Separation of concerns: frontend team can deploy without touching backend builds.
- RDS handles backup, failover, and patching — no database container in production.

**Local development:**  
`docker-compose.yml` includes a `postgres:16-alpine` service that mirrors the RDS configuration. Local and production schemas are kept in sync via Prisma migrations.

---

## ADR-005 — Pricing Plan Features as JSON

**Decision:** Store plan features as a `jsonb` array in PostgreSQL, not a separate join table.

**Rationale:**
- Features are a simple ordered list of strings. A join table adds schema complexity with no query benefit.
- `jsonb` in PostgreSQL is indexed and queryable; we do not currently need to filter or group by individual feature strings.
- Prisma's `Json` type maps directly to `jsonb`.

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
- Slugs are used for URL-safe tenant identification in future subdomain routing.
- Auto-generation reduces friction at onboarding; admins can override by providing a custom slug.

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
- The returned S3 URL is saved in the tenant record's `logo` field.
- The bucket, region, and account ID are environment variables; no values are hardcoded.

**Why no access keys?**
- IAM roles are the AWS-recommended approach for compute workloads — no credentials to rotate, leak, or store.
- The SDK resolves credentials transparently; no code change is needed when moving between ECS, EC2, or local development with configured AWS profiles.

**Tradeoffs:**
- Local development requires either a real S3 bucket with a developer IAM user profile, or a local S3 mock (e.g. LocalStack).
- The bucket must have a policy allowing `s3:GetObject` to `*` (or use CloudFront) for logos to be publicly accessible via URL.

---

## ADR-010 — Tenant Users and Roles

**Decision:**
- When a tenant is created, an initial admin user (`TenantUser`) is created in the same database transaction.
- Domain is a required field on every tenant.
- Roles are a standalone model managed by Xovo Systems admins; tenant admins will assign them to their staff in a future tenant portal.

**Tenant Users (`TenantUser` model):**
- Linked to a tenant via `tenantId` (CASCADE delete — removing a tenant removes all their users).
- Email is unique per tenant (same email can exist across different tenants).
- Password is bcrypt-hashed with 10 salt rounds; plain text is never stored.
- `isAdmin = true` marks the primary admin created at onboarding.
- The transaction pattern ensures no orphaned tenants (tenant + admin user created atomically or not at all).

**Roles (`Role` model):**
- System roles (`isSystem = true`) are seeded by the database seeder: Tenant Admin, Project Manager, Architect, Viewer.
- System roles cannot be deleted via the API (403 SYSTEM_ROLE_PROTECTED).
- Admins can add custom roles via the admin console.
- Roles are currently a standalone table with no foreign key to users — role assignment is planned for the tenant portal milestone.

**Why domain is required:**
- Domain is a core tenant identifier used for future subdomain routing (e.g. `acmearchitects.facet.io`).
- Making it required at creation ensures the data model is populated before routing infrastructure is built.
