# Architecture Overview — Facet v2

**Product:** Facet v2 — Enterprise SaaS for Architectural Firms  
**Owner:** Xovo Systems  
**Last updated:** 2026-04-29 (documents hub, folder template picker on project create)

---

## High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                         Internet / Browser                           │
└───────────────────────────────┬─────────────────────────────────────┘
                                │ HTTPS
                                ▼
┌─────────────────────────────────────────────────────────────────────┐
│                    AWS Application Load Balancer                      │
│              (TLS termination, routing by path / domain)             │
└──────────┬──────────────────┬───────────────────┬───────────────────┘
           │                  │                   │
  / (admin)|    /app (tenant) │      /api/* (API) │
           ▼                  ▼                   ▼
┌──────────────────┐ ┌──────────────────┐ ┌──────────────────────────┐
│ Frontend         │ │ Tenant App       │ │ Backend Container        │
│ (Admin Console)  │ │ (Tenant Portal)  │ │ Express + TypeScript     │
│ Next.js 15       │ │ Next.js 15       │ │ Port 3001                │
│ Port 3000        │ │ Port 3002        │ │ Drizzle ORM              │
└──────────────────┘ └──────────────────┘ └──────────┬───────┬───────┘
                                                      │ SQL   │ S3
                                                      │(TLS)  │(IAM role)
                                                      ▼       ▼
                                           ┌──────────────┐ ┌──────────────────┐
                                           │  AWS RDS     │ │  AWS S3               │
                                           │  PostgreSQL  │ │  Logos + documents    │
                                           │  Multi-AZ    │ │  (IAM role, 1 bucket) │
                                           └──────────────┘ └───────────────────────┘
```

---

## Container Details

### Frontend Container (`facet-frontend`)

| Property | Value |
|----------|-------|
| Base image | `node:20-alpine` |
| Framework | Next.js 15 (App Router) |
| Language | TypeScript |
| Styling | Tailwind CSS (custom components) |
| Port | 3000 |
| Output mode | `standalone` (lean image) |

**Responsibilities:**
- Renders the Xovo Systems admin console UI (tenant management, pricing, roles, document templates)
- Enforces route protection via Next.js Edge Middleware
- Communicates with the backend exclusively via the REST API

### Tenant App Container (`facet-tenant-app`)

| Property | Value |
|----------|-------|
| Base image | `node:20-alpine` |
| Framework | Next.js 15 (App Router) |
| Language | TypeScript |
| Styling | Tailwind CSS (custom components) |
| Port | 3002 |
| Output mode | `standalone` (lean image) |

**Responsibilities:**
- Serves all tenants from a single deployment — no per-tenant instances
- Identifies the active tenant by extracting the domain from the login email (e.g. `admin@argofacade.com` → resolves tenant with `domain = "argofacade.com"`)
- Applies tenant branding (logo, primary color) dynamically at runtime from the JWT/cookie payload
- Fetches branding on email-field blur (before login) for a seamless pre-login branded experience
- Provides a Documents hub (sidebar nav) listing all projects with direct links to each project's file explorer
- Template picker on the Create Project modal applies a folder scaffold to the new project's document store on creation

### Backend Container (`facet-backend`)

| Property | Value |
|----------|-------|
| Base image | `node:20-alpine` |
| Framework | Express 4 |
| Language | TypeScript (compiled to JS) |
| ORM | Drizzle ORM |
| Port | 3001 |

**Responsibilities:**
- Exposes the REST API (`/api/*`) — both admin console and tenant portal routes
- Validates requests using `express-validator`
- Manages auth: admin JWT (email/password) and tenant JWT (email-domain-based)
- Executes database operations via Drizzle ORM with full TypeScript type safety
- Provisions per-tenant PostgreSQL schemas on tenant creation
- Runs database migrations on container startup via `drizzle-kit migrate`
- Issues presigned S3 URLs for direct client-to-S3 file upload (15 min) and download (1 hour)
- Manages document-access permissions (canView / canUpload / canDownload) per project member

### Database (AWS RDS)

| Property | Value |
|----------|-------|
| Engine | PostgreSQL 16 |
| Local dev | Docker `postgres:16-alpine` |
| ORM | Drizzle ORM (SQL-first, pgSchema-aware) |
| Schema model | `public` schema for platform data; `tenant_{slug}` schema per tenant |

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
                    │     TenantUser       │   ┌───────────────┐
                    │──────────────────────│   │     Role      │
                    │ id (PK)              │   │───────────────│
                    │ tenantId (FK)        │   │ id (PK)       │
                    │ name                 │   │ name          │
                    │ email                │   │ description   │
                    │ password (bcrypt)    │   │ isSystem      │
                    │ isAdmin              │   │ createdAt     │
                    │ isActive             │   │ updatedAt     │
                    │ roleId (FK, nullable)│   └───────────────┘
                    │ createdAt            │
                    │ updatedAt            │
                    └──────────────────────┘
```

**Key constraints:**
- `tenants.domain` is UNIQUE — enforced at DB level and pre-flight in the service layer
- `tenant_users.email` is unique per tenant (same email may exist across different tenants)
- `tenant_users.roleId` is a nullable FK to `roles.id`; deleting a role sets it to NULL (`onDelete: "set null"`)
- Deleting a tenant cascades to all its `tenant_users`
- Roles are platform-global (Xovo Systems manages the list); tenant admins and HR Managers assign them to employees

### Per-Tenant Schemas (`tenant_{slug}`)

Each tenant gets a dedicated PostgreSQL schema provisioned at creation time. Tenant-scoped data (projects, tasks, folders, files, members) lives here, fully isolated from all other tenants.

```
Schema: tenant_argofacade
┌──────────────────────────┐   ┌──────────────────────────┐
│         Project          │   │           Task           │
│──────────────────────────│   │──────────────────────────│
│ id (PK)                  │◄──│ id (PK)                  │
│ name                     │   │ projectId (ref)          │
│ location                 │   │ title                    │
│ budget (NUMERIC 15,2)    │   │ description              │
│ handoverDate (DATE)      │   │ status                   │
│ clientName               │   │   TODO|IN_PROGRESS       │
│ description              │   │   DONE|BLOCKED           │
│ assignedPmId (→users)    │   │ priority LOW|MEDIUM|HIGH │
│ tasksDone / tasksTotal   │   │ assignedToId (→users)    │
│ createdAt / updatedAt    │   │ dueDate (DATE)           │
└──────────────────────────┘   │ createdById (→users)     │
         │                     └──────────────────────────┘
         │ 1:many
┌────────▼─────────────────┐   ┌──────────────────────────┐
│     ProjectFolder        │   │       ProjectFile        │
│──────────────────────────│   │──────────────────────────│
│ id (PK)                  │◄──│ id (PK)                  │
│ projectId (ref)          │   │ projectId (ref)          │
│ name                     │   │ folderId (ref, nullable) │
│ parentId (self-ref TEXT) │   │ name                     │
│ s3Key                    │   │ s3Key                    │
│ createdById (→users)     │   │ mimeType                 │
│ createdAt                │   │ sizeBytes                │
└──────────────────────────┘   │ status UPLOADING|        │
                               │   AVAILABLE|DELETING     │
┌──────────────────────────┐   │ uploadedById (→users)    │
│     ProjectMember        │   │ uploadedAt               │
│──────────────────────────│   │ createdAt / updatedAt    │
│ id (PK)                  │   └──────────────────────────┘
│ projectId (ref)          │
│ userId (→public.users)   │
│ canView (bool)           │
│ canUpload (bool)         │
│ canDownload (bool)       │
│ addedById (→users)       │
│ addedAt                  │
└──────────────────────────┘
```

References to `public.tenant_users` (assignedPmId, assignedToId, createdById, userId) are plain TEXT — no cross-schema FK constraints. Integrity is enforced in the service layer.

**Document store S3 key layout (single bucket):**
```
logos/                                         ← tenant logo images (uploaded via admin console)
tenant-{slug}/projects/{projectId}/{path}/     ← project document files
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

## Production Deployment (AWS)

### Recommended AWS Services

| Service | Purpose |
|---------|---------|
| ECS Fargate | Run frontend, tenant-app, and backend containers (serverless) |
| ECR | Container image registry |
| RDS (PostgreSQL 16, Multi-AZ) | Production database |
| ALB | Load balancer + TLS termination (routes by path/domain) |
| ACM | TLS certificates |
| Secrets Manager | Store `JWT_SECRET`, `TENANT_JWT_SECRET`, DB credentials |
| CloudWatch | Logs and metrics |

### Environment Variables (Production)

**Backend container (via Secrets Manager / ECS task definition):**
```
NODE_ENV=production
PORT=3001
DATABASE_URL=postgresql://...rds.amazonaws.com:5432/facet_db
JWT_SECRET=<from Secrets Manager>
JWT_EXPIRES_IN=8h
TENANT_JWT_SECRET=<from Secrets Manager>
TENANT_JWT_EXPIRES_IN=8h
FRONTEND_URL=https://admin.facet.xovosystems.com
TENANT_APP_URL=https://app.facet.xovosystems.com
AWS_REGION=ap-south-1
AWS_S3_BUCKET=<bucket name>
AWS_ACCOUNT_ID=<account id>
```

**Admin frontend container:**
```
NODE_ENV=production
NEXT_PUBLIC_API_URL=https://api.facet.xovosystems.com
```

**Tenant app container:**
```
NODE_ENV=production
NEXT_PUBLIC_API_URL=https://api.facet.xovosystems.com
```

> Note: `NEXT_PUBLIC_API_URL` is inlined at build time. Rebuild the image if this value changes.

---

## Security Considerations

| Concern | Mitigation |
|---------|-----------|
| JWT secret exposure | Stored in AWS Secrets Manager; never in code or git |
| User enumeration | Login always returns "Invalid credentials" regardless of whether email/domain exists |
| CORS | Backend allows only `FRONTEND_URL` and `TENANT_APP_URL` origins |
| SQL injection | Drizzle ORM uses parameterised queries — no raw SQL |
| Tenant data isolation | Each tenant's data lives in a dedicated PostgreSQL schema (`tenant_{slug}`) |
| Domain collision | `tenants.domain` is UNIQUE at DB level + pre-flight check in service layer |
| Brute force | Rate limiting (to be added — see future improvements) |
| Container security | `node:20-alpine` minimal image; no root user |

---

## Security Considerations (Document Store)

| Concern | Mitigation |
|---------|-----------|
| Unauthorised file access | Per-user `canView / canUpload / canDownload` flags in `project_members`; checked server-side on every document API call |
| Direct S3 uploads | Presigned `PutObject` URLs scoped to a single object key and expire after 15 minutes; client cannot upload to arbitrary keys |
| S3 credential exposure | IAM task role — no access keys in env vars or code; SDK resolves credentials transparently |
| Cross-tenant file access | S3 key prefix `tenant-{slug}/...` and per-schema DB isolation ensure tenants cannot reference each other's keys |

---

## Future Improvements

- [ ] Rate limiting on auth endpoints (e.g. express-rate-limit)
- [ ] SSO via Xovo Systems Microsoft Entra ID (see `docs/sso-migration.md`)
- [ ] Audit log table for all admin actions
- [x] Tenant portal Phase 2: Employee masters (admin + HR Manager RBAC)
- [ ] Tenant portal Phase 3: Role masters (tenant-side role management UI)
- [x] Tenant portal Phase 4: Task management — create, edit, copy across projects (admin + PM RBAC)
- [x] Tenant portal Phase 5: Document store — S3 presigned upload/download, folder templates, per-project access control
- [x] Tenant portal Phase 6: Documents hub sidebar page + folder template picker on project create
- [ ] Task photo uploads via S3 (attachment support)
- [ ] Razorpay billing integration
- [ ] AWS CloudFront CDN for frontend assets
