# Architecture Overview — Archline

**Product:** Archline — Enterprise SaaS for Architectural Firms  
**Owner:** Xovo Systems  
**Last updated:** 2026-04-30 (Phase 7: role-based document permissions, client invitations, audit log)

---

## High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                         Internet / Browser                           │
└───────────────────────────────┬─────────────────────────────────────┘
                                │ HTTPS
                                ▼
┌─────────────────────────────────────────────────────────────────────┐
│              AWS Application Load Balancer (ALB)                     │
│   TLS termination via ACM wildcard cert  ·  Host-based routing       │
│   admin.domain → frontend  ·  api.domain → backend                  │
│   app.domain   → tenant                                             │
└──────────┬──────────────────┬───────────────────┬───────────────────┘
           │                  │                   │
           ▼                  ▼                   ▼
┌──────────────────┐ ┌──────────────────┐ ┌──────────────────────────┐
│ Frontend         │ │ Tenant App       │ │ Backend Container        │
│ (Admin Console)  │ │ (Tenant Portal)  │ │ Express + TypeScript     │
│ Next.js 15       │ │ Next.js 15       │ │ Port 3001                │
│ Port 3000        │ │ Port 3002        │ │ Drizzle ORM              │
│ ECS Fargate      │ │ ECS Fargate      │ │ ECS Fargate              │
└──────────────────┘ └────────┬─────────┘ └──────────┬───────┬───────┘
                              │ SSR calls              │ SQL   │ S3 API
                              │ (Cloud Map DNS)        │ (TLS) │ (IAM role)
                              ▼                        ▼       ▼
                   backend.{name}.local:3001  ┌────────────┐ ┌──────────────┐
                   (internal VPC only)        │  AWS RDS   │ │  AWS S3      │
                                              │ PostgreSQL │ │  1 bucket    │
                                              │  Port 5432 │ │  logos/      │
                                              └────────────┘ │  tenant-*/   │
                                                             └──────────────┘
```

**Key routing rule:** Next.js server-side rendering in the tenant portal calls the backend via Cloud Map internal DNS (`http://backend.{cluster-name}.local:3001`) — traffic stays inside the VPC and never touches the public internet or the ALB.

---

## Container Details

### Frontend Container (`archline-frontend`)

| Property | Value |
|----------|-------|
| Base image | `node:20-alpine` (multi-stage build, `production` target) |
| Framework | Next.js 15 (App Router) |
| Language | TypeScript |
| Styling | Tailwind CSS (custom components, brand palette) |
| Port | 3000 |
| Output mode | `standalone` (lean image) |

**Responsibilities:**
- Renders the Xovo Systems admin console UI (tenant management, pricing, roles, document templates)
- Enforces route protection via Next.js Edge Middleware
- Communicates with the backend exclusively via the REST API
- `NEXT_PUBLIC_API_URL` is baked in at image build time as a Docker `--build-arg`

### Tenant App Container (`archline-tenant-app`)

| Property | Value |
|----------|-------|
| Base image | `node:20-alpine` (multi-stage build, `production` target) |
| Framework | Next.js 15 (App Router) |
| Language | TypeScript |
| Styling | Tailwind CSS (custom components, brand palette matching admin console) |
| Port | 3002 |
| Output mode | `standalone` (lean image) |

**Responsibilities:**
- Serves all tenants from a single deployment — no per-tenant instances
- Identifies the active tenant by extracting the domain from the login email
- Applies tenant branding (logo, primary colour) dynamically at runtime
- Fetches branding on email-field blur for a seamless pre-login branded experience
- Provides a Documents hub (sidebar) listing all projects with their file explorers
- Template picker on Create Project applies a folder scaffold on creation
- Inline file preview: opens PDFs and images directly in the browser via `Content-Disposition: inline` presigned URL
- SSR calls to the backend use `BACKEND_URL` (Cloud Map internal DNS) — client-side calls use `NEXT_PUBLIC_API_URL`

### Backend Container (`archline-backend`)

| Property | Value |
|----------|-------|
| Base image | `node:20-alpine` (multi-stage build, `production` target) |
| Framework | Express 4 |
| Language | TypeScript (compiled to JS) |
| ORM | Drizzle ORM |
| Port | 3001 |

**Responsibilities:**
- Exposes the REST API (`/api/*`) for both the admin console and tenant portal
- Validates requests using `express-validator`
- Manages auth: admin JWT (email/password) and tenant JWT (email-domain-based)
- Executes database operations via Drizzle ORM with full TypeScript type safety
- Provisions per-tenant PostgreSQL schemas on tenant creation
- Runs database migrations on container startup via `drizzle-kit migrate`
- Issues presigned S3 URLs:
  - **Upload** (`PutObject`, 15-min expiry) for direct client-to-S3 upload
  - **Download** (`GetObject`, 1-hr expiry, `Content-Disposition: attachment`) for forced file download
  - **Preview** (`GetObject`, 1-hr expiry, `Content-Disposition: inline`) for inline browser rendering of PDFs and images
- Configures S3 bucket CORS on startup (`PutBucketCorsCommand`) so browsers can PUT directly via presigned URLs
- Enforces role-based document permissions (4-level: NOT_SET/NONE/VIEWER/FULL) with inheritance through folder trees, per-folder and per-file overrides, and bulk push-down
- Uses AWS IAM task role (no access keys in environment); falls back to explicit `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` if provided (local development only)

### Database (AWS RDS)

| Property | Value |
|----------|-------|
| Engine | PostgreSQL 16 |
| Local dev | Docker `postgres:16-alpine` |
| ORM | Drizzle ORM (SQL-first, pgSchema-aware) |
| Schema model | `public` schema for platform data; `tenant_{slug}` schema per tenant |
| Instance class | `db.t3.micro` (configurable) |
| Storage | gp3, AES-256 encrypted, auto-scaling up to 5× allocated |
| Backups | 7-day retention, final snapshot on deletion |
| Monitoring | Enhanced monitoring (60 s interval) + Performance Insights |

---

## Data Model

### Platform Schema (`public`)

```
┌──────────┐        ┌──────────────────────┐        ┌───────────────┐
│  Admin   │        │       Tenant         │        │  PricingPlan  │
│──────────│        │──────────────────────│        │───────────────│
│ id (PK)  │        │ id (PK)              │        │ id (PK)       │
│ email    │        │ name                 │        │ name          │
│ password │        │ slug                 │   ┌───►│ price         │
│ name     │        │ email                │   │    │ currency      │
│ createdAt│        │ phone                │   │    │ maxUsers      │
│ updatedAt│        │ address              │   │    │ maxProjects   │
└──────────┘        │ logo (S3 URL)        │   │    │ features[]    │
                    │ domain (UNIQUE)      │   │    │ isActive      │
                    │ colorCode (#hex)     │   │    │ createdAt     │
                    │ status (enum)        │   │    │ updatedAt     │
                    │ planId (FK)──────────┼───┘    └───────────────┘
                    │ createdAt            │
                    │ updatedAt            │
                    └──────────┬───────────┘
                               │ 1:many
                    ┌──────────▼───────────┐
                    │     TenantUser       │   ┌───────────────────┐
                    │──────────────────────│   │       Role        │
                    │ id (PK)              │   │───────────────────│
                    │ tenantId (FK)        │   │ id (PK)           │
                    │ name                 │   │ name              │
                    │ email                │   │ description       │
                    │ password (bcrypt)    │   │ isSystem          │
                    │ isAdmin              │   │ createdAt         │
                    │ isActive             │   │ updatedAt         │
                    │ mustChangePassword   │   └───────────────────┘
                    │ roleId (FK, nullable)│
                    │ createdAt            │   ┌───────────────────┐
                    │ updatedAt            │   │   DocumentTag     │
                    └──────────────────────┘   │───────────────────│
                                               │ id (PK)           │
                                               │ name (UNIQUE)     │
                                               │ createdAt         │
                                               └───────────────────┘
```

**Key constraints:**
- `tenants.domain` is UNIQUE — enforced at DB level and pre-flight in the service layer
- `tenant_users.email` is unique per tenant (same email may exist across different tenants)
- `tenant_users.roleId` is a nullable FK to `roles.id`; deleting a role sets it to NULL (`onDelete: "set null"`)
- `tenant_users.mustChangePassword` — set true for invited clients; cleared on `complete-first-login`
- Deleting a tenant cascades to all its `tenant_users`
- Roles are platform-global (9 system roles seeded): Project Manager, Senior Architect, Finance Manager, Engineer, Architect, Consultant, Client, HR Manager, HR

### Per-Tenant Schemas (`tenant_{slug}`)

Each tenant gets a dedicated PostgreSQL schema provisioned at creation time. Tenant-scoped data (projects, tasks, folders, files, members, permissions, invitations) lives here, fully isolated from all other tenants.

```
Schema: tenant_argofacade

┌──────────────────────────┐   ┌──────────────────────────┐
│         Project          │   │           Task           │
│──────────────────────────│   │──────────────────────────│
│ id (PK)                  │◄──│ id (PK)                  │
│ name                     │   │ projectId (ref)          │
│ location / budget        │   │ title / description      │
│ handoverDate (DATE)      │   │ status (enum)            │
│ clientName / description │   │ priority (enum)          │
│ assignedPmId (→users)    │   │ assignedToId (→users)    │
│ assignedSaId / FmId      │   │ dueDate / createdById    │
│ consultantId/Email       │   └──────────────────────────┘
│ clientEmail / Mobile     │
│ tasksDone / tasksTotal   │
│ createdAt / updatedAt    │
└──────────────────────────┘
         │ 1:many
┌────────▼─────────────────┐   ┌──────────────────────────┐
│     ProjectFolder        │   │       ProjectFile        │
│──────────────────────────│   │──────────────────────────│
│ id (PK)                  │◄──│ id (PK)                  │
│ projectId (ref)          │   │ projectId (ref)          │
│ name                     │   │ folderId (ref, nullable) │
│ parentId (self-ref TEXT) │   │ name                     │
│ s3Key (folder prefix)    │   │ currentVersionId (ref)   │
│ stopInheritance (bool)   │   │ documentType (enum, opt) │
│ documentType (enum, opt) │   │ tags (TEXT[], opt)       │
│ tags (TEXT[], opt)       │   │ createdById / createdAt  │
│ createdById / createdAt  │   │ updatedAt                │
└──────────────────────────┘   └──────────────────────────┘
                                         │ 1:many
                               ┌─────────▼────────────────┐
                               │   ProjectFileVersion     │
                               │──────────────────────────│
                               │ id (PK)                  │
                               │ fileId (ref)             │
                               │ versionNumber            │
                               │ s3Key                    │
                               │ mimeType / sizeBytes     │
                               │ uploadStatus (enum)      │
                               │ workflowStatus (enum)    │
                               │ uploadedById / isLatest  │
                               └──────────────────────────┘

┌──────────────────────────┐   ┌──────────────────────────┐
│     ProjectMember        │   │  FileApprovalRequest     │
│──────────────────────────│   │──────────────────────────│
│ id (PK)                  │   │ id (PK)                  │
│ projectId (ref)          │   │ fileId / versionId (ref) │
│ userId (→public.users)   │   │ workflowType (enum)      │
│ roleId (→public.roles)   │   │ status (enum)            │
│ UNIQUE(project,user,role)│   │ requestedById            │
│ addedById / addedAt      │   └──────────────────────────┘
└──────────────────────────┘
                                         │ 1:many
┌──────────────────────────┐   ┌─────────▼────────────────┐
│  FolderRolePermission    │   │   FileApprovalStep       │
│──────────────────────────│   │──────────────────────────│
│ id (PK)                  │   │ id (PK)                  │
│ folderId (ref)           │   │ requestId / fileId       │
│ roleId (→public.roles)   │   │ versionId (ref)          │
│ permission (enum)        │   │ stage (enum)             │
│ setById / setAt          │   │ stepOrder / status       │
└──────────────────────────┘   │ approverId / approverEmail│
                               │ magicToken (64-char hex) │
┌──────────────────────────┐   │ magicTokenExpiresAt      │
│  FileRolePermission      │   └──────────────────────────┘
│──────────────────────────│
│ id (PK)                  │   ┌──────────────────────────┐
│ fileId (ref)             │   │   PermissionAuditLog     │
│ roleId (→public.roles)   │   │──────────────────────────│
│ permission (enum)        │   │ id (PK)                  │
│ setById / setAt          │   │ entityType / entityId    │
└──────────────────────────┘   │ entityName / entityPath  │
                               │ roleId / roleName        │
┌──────────────────────────┐   │ previousPermission       │
│   ClientInvitation       │   │ newPermission            │
│──────────────────────────│   │ changeType (enum)        │
│ id (PK)                  │   │ changedById / changedAt  │
│ projectId / userId (ref) │   └──────────────────────────┘
│ email / name             │
│ invitedById              │
│ expiresAt / acceptedAt   │
│ isActive                 │
└──────────────────────────┘
```

References to `public.tenant_users` and `public.roles` are plain TEXT — no cross-schema FK constraints. Integrity is enforced in the service layer.

**Permission model summary:**
- 4 levels: `NOT_SET` (inherit from parent folder), `NONE` (deny), `VIEWER` (view + inline preview), `FULL` (view + preview + upload + download + delete + manage)
- Resolution: walks `parentId` chain; `stopInheritance = true` on a folder blocks propagation upward
- Most-permissive wins across multiple roles on the same project member
- Project Manager always resolves to FULL (bypass); tenant admin bypasses all checks
- Mutations are logged to `permission_audit_log` (exportable as CSV/PDF)

**Document store S3 key layout (single bucket):**
```
logos/                                               ← tenant logo images
tenant-{slug}/projects/{projectId}/{path}/{file}     ← versioned file bytes
tenant-{slug}/projects/{projectId}/{path}/           ← folder prefix markers
```

---

## Authentication Flows

### Admin Console (Local JWT)

```
Browser                 Frontend              Backend              Database
   │                       │                     │                    │
   │──── POST /login ──────►                     │                    │
   │                       │── POST /api/auth/login ─────────────────►│
   │                       │                     │── findUnique(email)►│
   │                       │                     │◄──── Admin record ──│
   │                       │                     │── bcrypt.compare()  │
   │                       │                     │── jwt.sign()        │
   │                       │◄── { token, admin } ─│                    │
   │◄──── Store in cookie ─│                     │                    │
   │── GET /dashboard ─────►                     │                    │
   │  (Middleware checks   │                     │                    │
   │   cookie, allows)     │                     │                    │
   │◄──── Dashboard page ──│                     │                    │
```

### Tenant Portal (Email-Domain-Based)

```
Browser                Tenant App             Backend              Database
   │                       │                     │                    │
   │── Type email ─────────►                     │                    │
   │  (onBlur fires)       │── GET /api/tenant/config/by-domain/:d ──►│
   │                       │                     │── find tenant by    │
   │                       │                     │   domain column    │
   │                       │◄── { logo, colorCode }────────────────────│
   │◄── Branding applied ──│                     │                    │
   │                       │                     │                    │
   │── POST /login ─────────►                    │                    │
   │                       │── POST /api/tenant/auth/login ───────────►│
   │                       │                     │── extract domain    │
   │                       │                     │   from email        │
   │                       │                     │── find tenant by    │
   │                       │                     │   domain (UNIQUE)  │
   │                       │                     │── find user in      │
   │                       │                     │   tenant schema    │
   │                       │                     │── bcrypt.compare()  │
   │                       │                     │── jwt.sign()        │
   │                       │◄── { token, user, tenant } ───────────────│
   │◄── Store in cookies ──│                     │                    │
   │── GET /dashboard ─────►                     │                    │
   │  (Middleware checks   │                     │                    │
   │   cookie, allows)     │                     │                    │
   │◄──── Dashboard page ──│                     │                    │
```

### Future — Admin Console SSO

```
Browser          Frontend             Xovo Systems IdP    Backend
   │                │                       │                │
   │─ Click Sign in►│                       │                │
   │                │── Redirect to IdP ────►                │
   │                │                       │                │
   │                │◄── Auth code ─────────│                │
   │                │── Exchange for tokens ►                │
   │                │◄── OIDC access token ─│                │
   │                │                       │                │
   │                │── API call with access token ──────────►│
   │                │                       │   JWKS verify  │
   │                │◄──────────── Response ─────────────────│
```

See `docs/sso-migration.md` for the complete migration guide.

---

## Document Upload & Preview Flow

### Upload (Two-Step Presigned URL)

```
Browser / Client          Backend                    S3
      │                      │                        │
      │─ POST /files/upload ─►│                       │
      │  { name, mimeType,   │                        │
      │    sizeBytes,        │── Create ProjectFile   │
      │    folderId, tags }  │   + version v1         │
      │                      │   status=UPLOADING     │
      │                      │── Generate PutObject   │
      │                      │   presigned URL (15m)  │
      │◄── { uploadUrl,      │                        │
      │      fileId,         │                        │
      │      versionId }     │                        │
      │                      │                        │
      │─ PUT <uploadUrl> ────────────────────────────►│
      │  (file bytes)        │                        │
      │◄── 200 OK ────────────────────────────────────│
      │                      │                        │
      │─ POST /files/{id}/confirm ──►                 │
      │                      │── version status=AVAILABLE
      │◄── { success: true } │   workflowStatus=DRAFT │
```

New versions follow the same flow using `/new-version-url` + `/confirm-new-version`. Previous versions are never deleted — `project_files.currentVersionId` always points to the latest. Restoring a previous version issues a new S3 `CopyObject` and creates a new version record.

### Preview vs Download

| Action | Response Header | Resolved Permission | Expiry |
|--------|----------------|---------------------|--------|
| Preview | `Content-Disposition: inline` | VIEWER or FULL | 1 hour |
| Download | `Content-Disposition: attachment` | FULL | 1 hour |

The browser opens preview URLs in a new tab and renders the file natively (PDF viewer, image). Download URLs trigger the browser's save-file dialog.

### Document Approval Workflow

Two workflow types, both starting from a DRAFT file version:

**DESIGN:** `DRAFT → PENDING_PM → PENDING_SA → AWAITING_PM_ACTION → [PENDING_CONSULTANT →] PENDING_CLIENT → APPROVED`

**FINANCE:** `DRAFT → PENDING_PM → PENDING_FM → APPROVED`

Any stage can transition to `REJECTED`. PM, admin, or the uploader can cancel back to `DRAFT`. External approvers (consultant, client) receive a one-time magic-link email (64-char hex token, 1-hour expiry) and respond via a public `/review/:token` page — no account required.

---

## Local Development Setup

```bash
# 1. Clone and enter the repo
git clone <repo-url> && cd Facet_v2

# 2. Copy environment files
cp .env.example .env
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
cp tenant-app/.env.example tenant-app/.env

# 3. Start all services (PostgreSQL + backend + admin frontend + tenant app)
docker compose up --build

# 4. Open the admin console  →  http://localhost:3000
#    Login: admin@xovosystems.com / Admin@Xovo2024!

# 5. Open the tenant portal  →  http://localhost:3002
#    Login with any tenant user email; tenant resolved from email domain
```

**Services started by `docker compose up`:**

| Service | URL | Notes |
|---------|-----|-------|
| PostgreSQL | `localhost:5432` | Migrations + seed run automatically on first start |
| Backend API | `localhost:3001` | Swagger UI at `localhost:3001/api/docs` |
| Admin Console | `localhost:3000` | Xovo Systems internal tool |
| Tenant Portal | `localhost:3002` | Single deployment for all tenants |

**S3 uploads locally:**  
Set `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, and `AWS_S3_BUCKET` in the root `.env`. Docker Compose reads these and passes them to the backend container. In production on ECS the IAM task role is used instead — no credentials in the environment.

**Running backend commands manually (outside Docker):**

```bash
cd backend
npm run dev              # Dev server (ts-node-dev, hot-reload)
npm run db:generate      # Generate SQL migration from schema changes
npm run db:migrate       # Apply pending migrations
npm run db:studio        # Drizzle Studio (visual DB browser)
npm run db:seed          # Re-run the seeder (idempotent)
```

---

## Production Deployment (AWS — Terraform)

The full AWS infrastructure is defined in Terraform (`terraform/`). See [`terraform/README.md`](../../terraform/README.md) for the step-by-step deployment guide.

### AWS Services Provisioned

| Service | Purpose |
|---------|---------|
| ECS Fargate | Run frontend, tenant-app, and backend containers (serverless) |
| ECR | Private container image registry (one repo per service) |
| RDS PostgreSQL 16 | Production database with enhanced monitoring and automated backups |
| ALB | HTTPS load balancer with host-based routing and TLS termination |
| ACM | Wildcard TLS certificate (`*.domain`) with DNS validation |
| Route53 | DNS records for three subdomains (admin, api, app) |
| AWS Cloud Map | Internal service discovery — tenant SSR calls backend via private DNS |
| SSM Parameter Store | SecureString storage for `DATABASE_URL` and `JWT_SECRET` |
| S3 | Tenant logos and project documents (encrypted, private, CORS-enabled) |
| CloudWatch | Log groups for all three ECS services (30-day retention) |
| VPC Gateway Endpoint | Keeps S3 traffic on the AWS backbone (no NAT cost for S3) |

### Environment Variables (Production)

**Backend container** — non-secret values via ECS task definition `environment` block:

```
NODE_ENV=production
PORT=3001
AWS_REGION=us-east-1
AWS_S3_BUCKET=<bucket-name>
SES_FROM_EMAIL=noreply@archline.dev
SNS_SENDER_ID=Archline
FRONTEND_URL=https://admin.example.com
TENANT_APP_URL=https://app.example.com
JWT_EXPIRES_IN=8h
```

**Backend container** — secrets injected from SSM Parameter Store at container start:

```
DATABASE_URL=postgresql://user:pass@rds-host:5432/dbname   ← SSM SecureString
JWT_SECRET=<random 64-char string>                         ← SSM SecureString
```

**Tenant app container** — environment:

```
NODE_ENV=production
PORT=3002
BACKEND_URL=http://backend.{cluster-name}.local:3001   ← Cloud Map (SSR → backend)
```

**Both frontend containers** — build-time ARG (baked into Docker image):

```
NEXT_PUBLIC_API_URL=https://api.example.com   ← must be set at docker build time
```

> Rebuilding the frontend or tenant-app image is required whenever `NEXT_PUBLIC_API_URL` changes.

---

## Security Considerations

| Concern | Mitigation |
|---------|-----------|
| JWT secret exposure | Stored in AWS SSM Parameter Store (SecureString); injected at ECS container start; never in code or plaintext env vars |
| Database password exposure | Full `DATABASE_URL` (including password) stored as SSM SecureString; injected at ECS container start |
| User enumeration | Login always returns "Invalid credentials" regardless of whether email/domain exists |
| CORS | Backend allows only `FRONTEND_URL` and `TENANT_APP_URL` origins for API; S3 CORS allows `*` (presigned URL is the security layer) |
| SQL injection | Drizzle ORM uses parameterised queries — no raw SQL |
| Tenant data isolation | Each tenant's data lives in a dedicated PostgreSQL schema (`tenant_{slug}`) |
| Domain collision | `tenants.domain` is UNIQUE at DB level + pre-flight check in service layer |
| Brute force | Rate limiting (to be added — see future improvements) |
| Container security | `node:20-alpine` minimal image; no root user |
| AWS credentials | IAM task role on ECS — no access keys stored anywhere in production |
| S3 public access | Bucket has full public-access block; all file access via presigned URLs only |

### Document Store Security

| Concern | Mitigation |
|---------|-----------|
| Unauthorised file access | Role-based 4-level permissions (NOT_SET/NONE/VIEWER/FULL) resolved per folder/file per request; PM and tenant admin always bypass |
| Permission inheritance | `stopInheritance` flag at folder level; most-permissive across roles wins; all changes logged to `permission_audit_log` |
| Direct S3 uploads | Presigned `PutObject` URLs scoped to a single object key, expire after 15 minutes; client cannot upload to arbitrary keys |
| S3 credential exposure | IAM task role — no access keys in env vars or code; SDK resolves credentials transparently |
| Cross-tenant file access | S3 key prefix `tenant-{slug}/...` and per-schema DB isolation ensure tenants cannot reference each other's keys |
| Preview URL abuse | Inline presigned URLs expire after 1 hour; cannot be used to upload or list bucket contents |
| Magic-link abuse | 64-char hex token per approval step, 1-hour expiry; token is single-use (step status moves to APPROVED/REJECTED on submission) |
| Client account security | Invited clients receive a temporary bcrypt-hashed password; `mustChangePassword=true` is enforced by middleware — the `/dashboard` is unreachable until a permanent password is set via `/change-password` |

---

## Future Improvements

- [ ] Rate limiting on auth endpoints (e.g. express-rate-limit)
- [ ] SSO via Xovo Systems Microsoft Entra ID (see `docs/sso-migration.md`)
- [ ] Tenant portal Phase 3: Role masters (tenant-side role management UI)
- [ ] Admin console: document tags management page
- [ ] Admin console: template folder permission grid
- [ ] Task photo / attachment uploads via S3
- [ ] Scheduled cleanup of stale `UPLOADING` file records (> 30 min old)
- [ ] Razorpay billing integration
- [ ] AWS CloudFront CDN for frontend static assets
- [ ] Central magic-token index table for O(1) lookups (replaces full tenant-schema scan at scale)
