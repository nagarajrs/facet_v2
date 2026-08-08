# Archline

> Enterprise SaaS platform for architectural firms — people and project management.  
> Developed by **Xovo Systems**.

---

## Overview

Archline is a multi-tenant, cloud-hosted SaaS product purpose-built for architectural firms. It provides tools for managing people (staff, roles, capacity) and projects (phases, deliverables, scheduling, document stores).

The platform has two distinct frontends:
- **Admin Console** (`frontend/`) — internal Xovo Systems tool for onboarding tenants and managing subscriptions.
- **Tenant Portal** (`tenant-app/`) — the application used by architectural firm staff to manage projects and people. A single deployment serves all tenants; the active tenant is identified by the user's email domain at login.

---

## Architecture

| Layer | Technology |
|-------|-----------|
| Admin Frontend | Next.js 15 (App Router), TypeScript, Tailwind CSS |
| Tenant Frontend | Next.js 15 (App Router), TypeScript, Tailwind CSS |
| Backend | Node.js, Express 4, TypeScript |
| ORM | Drizzle ORM (platform layer: `public` schema; tenant data: per-tenant `tenant_{slug}` schemas) |
| Database | PostgreSQL 16 (local: Docker, production: AWS RDS) |
| Auth | JWT + bcrypt (admin: email/password; tenant users: email-domain-based; SSO via Xovo Systems IdP — planned) |
| File Storage | AWS S3 — single bucket, IAM role auth, presigned URLs for direct client upload/download/preview |
| Infrastructure | AWS ECS Fargate + RDS + ALB + ACM + S3 + SSM — provisioned via Terraform |

For full architecture details see [`docs/architecture/overview.md`](docs/architecture/overview.md).  
For infrastructure provisioning see [`terraform/README.md`](terraform/README.md).

---

## Project Structure

```
Facet_v2/
├── backend/                    # Express REST API
│   ├── src/
│   │   ├── config/             # Environment, database client, S3, SES, SNS
│   │   ├── controllers/        # Route handler functions
│   │   ├── db/                 # Drizzle schema, tenant schema, seed
│   │   ├── docs/               # swagger.yaml (served at /api/docs)
│   │   ├── middleware/         # Auth (JWT), error handling
│   │   ├── routes/             # Express routers
│   │   ├── services/           # Business logic
│   │   ├── types/              # Shared TypeScript types
│   │   ├── app.ts              # Express app factory
│   │   └── server.ts           # HTTP server + graceful shutdown + S3 CORS setup
│   ├── drizzle/
│   │   └── migrations/         # SQL migration files (committed to version control)
│   └── Dockerfile
├── frontend/                   # Next.js admin console (Xovo Systems internal)
│   ├── src/
│   │   ├── app/                # App Router pages and layouts
│   │   │   ├── login/          # Admin login page
│   │   │   └── dashboard/      # Protected dashboard pages
│   │   ├── components/         # Reusable React components
│   │   │   ├── layout/         # Sidebar, Header
│   │   │   ├── tenants/        # Tenant table, modals, detail panel
│   │   │   ├── pricing/        # Pricing cards, modals
│   │   │   └── roles/          # Role management
│   │   ├── lib/                # API client, auth helpers, utils
│   │   ├── middleware.ts        # Next.js Edge Middleware (route guard)
│   │   └── types/              # Shared TypeScript types
│   └── Dockerfile
├── tenant-app/                 # Next.js tenant portal (one deployment, all tenants)
│   ├── src/
│   │   ├── app/                # App Router pages and layouts
│   │   │   ├── login/          # Tenant user login (domain-based identification)
│   │   │   ├── change-password/    # First-login password change (invited clients)
│   │   │   └── dashboard/      # Protected portal pages
│   │   │       ├── projects/       # Project management
│   │   │       │   └── [id]/
│   │   │       │       ├── documents/  # S3 document store per project
│   │   │       │       │   └── files/[fileId]/  # File detail + approval timeline + version history
│   │   │       │       └── audit/      # Permission audit log viewer
│   │   │       ├── documents/      # Documents hub (browse all projects' file stores)
│   │   │       ├── employees/      # Employee masters
│   │   │       ├── roles/          # Role masters (coming soon)
│   │   │       └── timeline/       # Timeline (coming soon)
│   │   ├── components/         # Reusable components (layout, projects)
│   │   ├── context/            # TenantContext (branding, config)
│   │   ├── lib/                # API client, auth helpers
│   │   └── types/              # TypeScript types
│   └── Dockerfile
├── terraform/                  # AWS infrastructure-as-code (Terraform)
│   ├── main.tf                 # Provider config, locals
│   ├── variables.tf            # All input variables
│   ├── networking.tf           # VPC, subnets, NAT, S3 VPC endpoint
│   ├── security.tf             # Security groups (ALB, ECS, RDS)
│   ├── iam.tf                  # ECS roles, S3/SES/SNS policies, SSM secrets
│   ├── ecr.tf                  # ECR repositories + lifecycle policies
│   ├── rds.tf                  # RDS PostgreSQL 16 + monitoring role
│   ├── s3.tf                   # S3 bucket, encryption, CORS, public-access block
│   ├── alb.tf                  # ALB, ACM cert, Route53, target groups, listeners
│   ├── ecs.tf                  # ECS cluster, Cloud Map, 3 Fargate task defs + services
│   ├── cloudwatch.tf           # CloudWatch log groups
│   ├── outputs.tf              # ALB DNS, ECR URLs, docker push commands
│   └── terraform.tfvars.example
├── docs/
│   ├── technical-decisions.md  # Architecture Decision Records (ADRs)
│   ├── sso-migration.md        # Step-by-step guide to migrate to SSO
│   ├── api/
│   │   └── swagger.yaml        # OpenAPI 3.0 specification (mirrors backend/src/docs/)
│   └── architecture/
│       └── overview.md         # Architecture diagrams and deployment guide
├── docker-compose.yml          # Local development environment
└── .env.example                # Root environment variable template
```

---

## Getting Started (Local Development)

### Prerequisites

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (includes Docker Compose)
- Node.js 20+ (optional — only needed to run outside Docker)
- AWS credentials (optional — required only for S3 file uploads; see below)

### 1. Clone and configure

```bash
git clone <repo-url>
cd Facet_v2

# Copy environment templates
cp .env.example .env
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
cp tenant-app/.env.example tenant-app/.env
```

Edit `.env` if you want to change default passwords or ports. To enable S3 uploads locally, add your AWS credentials to the root `.env`:

```
AWS_ACCESS_KEY_ID=<your key>
AWS_SECRET_ACCESS_KEY=<your secret>
AWS_REGION=us-east-2
AWS_S3_BUCKET=<your bucket name>
```

> In production on ECS, the containers use the IAM task role — no credentials needed in the environment.

### 2. Start all services

```bash
docker compose up --build
```

This starts:
- **PostgreSQL** on `localhost:5432`
- **Backend API** on `localhost:3001`
- **Admin Frontend** on `localhost:3000`
- **Tenant Portal** on `localhost:3002`

### 3. Database migrations and seed (first time only)

Migrations and seed run automatically on container startup. Nothing extra to run on first launch.

### 4. Open the admin console

Navigate to **http://localhost:3000**

**Default admin credentials:**

| Field | Value |
|-------|-------|
| Email | `admin@xovosystems.com` |
| Password | `Admin@Xovo2024!` |

> Change the default password immediately in any non-local environment.

### 5. Open the tenant portal

Navigate to **http://localhost:3002**

Log in with the email and password set for a tenant's admin user when the tenant was created. The portal identifies the tenant from the domain part of the email address (e.g. logging in with `admin@argofacade.com` loads the `argofacade.com` tenant).

---

## API

The REST API is documented as an interactive Swagger UI served directly by the backend:

**Swagger UI (local):** [`http://localhost:3001/api/docs`](http://localhost:3001/api/docs)

**Raw spec:** [`docs/api/swagger.yaml`](docs/api/swagger.yaml)

**Base URL (local):** `http://localhost:3001/api`

### Admin Console Endpoints

| Method | Path | Description |
|--------|------|-------------|
| POST | `/auth/login` | Admin login (returns JWT) |
| POST | `/auth/logout` | Stateless logout |
| GET | `/auth/me` | Get current admin profile |
| GET | `/tenants` | List tenants (paginated, searchable) |
| POST | `/tenants` | Create a tenant + provision its schema |
| GET | `/tenants/:id` | Get a single tenant |
| PUT | `/tenants/:id` | Update tenant fields + optional admin credentials |
| GET | `/tenants/:id/admin` | Get tenant admin user (name + email) |
| PATCH | `/tenants/:id/status` | Change tenant lifecycle status |
| DELETE | `/tenants/:id` | Delete a tenant |
| GET | `/pricing` | List pricing plans |
| POST | `/pricing` | Create a pricing plan |
| GET | `/pricing/:id` | Get a single plan |
| PUT | `/pricing/:id` | Update a plan |
| PATCH | `/pricing/:id/deactivate` | Soft-delete a plan |
| DELETE | `/pricing/:id` | Hard-delete (only if no tenants) |
| POST | `/upload/logo` | Upload tenant logo → returns S3 URL |
| GET | `/roles` | List all roles (system + custom) |
| POST | `/roles` | Create a custom role |
| GET | `/roles/:id` | Get a single role |
| PUT | `/roles/:id` | Update a role |
| DELETE | `/roles/:id` | Delete a custom role (system roles protected) |
| GET | `/templates` | List all folder templates (platform + tenant-private) |
| POST | `/templates` | Create a template |
| GET | `/templates/:id` | Get template with full folder tree |
| PUT | `/templates/:id` | Update template name/description |
| DELETE | `/templates/:id` | Delete template |
| POST | `/templates/:id/folders/:folderId` | Add child folder to template |
| PUT | `/templates/:id/folders/:folderId` | Rename a folder in template |
| DELETE | `/templates/:id/folders/:folderId` | Delete a folder from template |

### Tenant Portal Endpoints

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/tenant/auth/login` | Public | Tenant user login (tenant derived from email domain) |
| POST | `/tenant/auth/complete-first-login` | Tenant JWT | Set permanent password (invited client first login) |
| GET | `/tenant/config/by-domain/:domain` | Public | Fetch tenant branding by email domain |
| GET | `/tenant/dashboard/summary` | Tenant JWT | Dashboard aggregate counts |
| GET | `/tenant/users` | Tenant JWT | List active users in the tenant |
| GET | `/tenant/roles` | Tenant JWT | List platform roles (for dropdowns) |
| GET | `/tenant/tags` | Tenant JWT | List platform document tags |
| GET | `/tenant/projects` | Tenant JWT | List projects (paginated, searchable) |
| POST | `/tenant/projects` | Admin | Create a project |
| GET | `/tenant/projects/:id` | Tenant JWT | Get a single project |
| PUT | `/tenant/projects/:id` | Tenant JWT | Update a project |
| DELETE | `/tenant/projects/:id` | Tenant JWT | Delete a project |
| GET | `/tenant/employees` | Tenant JWT | List employees |
| POST | `/tenant/employees` | Admin/HR | Create employee |
| PUT | `/tenant/employees/:id` | Admin/HR | Update employee |
| PATCH | `/tenant/employees/:id/status` | Admin/HR | Activate / deactivate employee |
| GET | `/tenant/tasks` | Tenant JWT | List tasks (filterable by project, status, priority) |
| POST | `/tenant/tasks` | Admin/PM | Create a task |
| PUT | `/tenant/tasks/:id` | Admin/PM | Update a task |
| DELETE | `/tenant/tasks/:id` | Admin/PM | Delete a task |
| GET | `/tenant/templates` | Tenant JWT | List available folder templates |
| POST | `/tenant/templates` | Admin/PM | Create a tenant-private template |
| GET | `/tenant/templates/:id` | Tenant JWT | Get template with folder tree |
| POST/PUT/DELETE | `/tenant/templates/:id/folders/:folderId` | Admin/PM | Manage template folders |
| POST | `/tenant/projects/:id/documents/apply-template` | Admin/PM | Apply folder template to project |
| GET | `/tenant/projects/:id/documents/folders` | VIEWER+ | List project folders |
| POST | `/tenant/projects/:id/documents/folders` | FULL | Create folder |
| DELETE | `/tenant/projects/:id/documents/folders/:folderId` | FULL | Delete folder |
| GET | `/tenant/projects/:id/documents/folders/:folderId/permissions` | Admin/PM | Get folder permission matrix |
| POST | `/tenant/projects/:id/documents/folders/:folderId/permissions` | Admin/PM | Set a role's permission on a folder |
| POST | `/tenant/projects/:id/documents/folders/:folderId/push-down` | Admin/PM | Push permission down to all child folders |
| PATCH | `/tenant/projects/:id/documents/folders/:folderId/inheritance` | Admin/PM | Toggle stop-inheritance flag |
| GET | `/tenant/projects/:id/documents/files` | VIEWER+ | List project files |
| GET | `/tenant/projects/:id/documents/files/check` | FULL | Check if filename already exists |
| POST | `/tenant/projects/:id/documents/files/upload` | FULL | Request presigned S3 upload URL (new file) |
| POST | `/tenant/projects/:id/documents/files/:fileId/confirm` | FULL | Confirm upload complete |
| GET | `/tenant/projects/:id/documents/files/:fileId` | VIEWER+ | File detail (versions + approval history) |
| GET | `/tenant/projects/:id/documents/files/:fileId/view` | VIEWER+ | Presigned URL for inline browser preview |
| GET | `/tenant/projects/:id/documents/files/:fileId/download` | FULL | Presigned URL for file download |
| DELETE | `/tenant/projects/:id/documents/files/:fileId` | FULL | Delete file and all versions |
| POST | `/tenant/projects/:id/documents/files/:fileId/new-version-url` | FULL | Request presigned URL for new version |
| POST | `/tenant/projects/:id/documents/files/:fileId/confirm-new-version` | FULL | Confirm new version upload |
| POST | `/tenant/projects/:id/documents/files/:fileId/restore-version` | Admin/PM | Restore a previous version |
| POST | `/tenant/projects/:id/documents/files/:fileId/request-approval` | Admin/PM | Start approval workflow |
| POST | `/tenant/projects/:id/documents/files/:fileId/respond` | Tenant JWT | Approve or reject current approval step |
| POST | `/tenant/projects/:id/documents/files/:fileId/cancel-approval` | Admin/PM | Cancel active approval request |
| POST | `/tenant/projects/:id/documents/files/:fileId/share-consultant` | Admin/PM | Share with external consultant (magic link) |
| POST | `/tenant/projects/:id/documents/files/:fileId/share-client` | Admin/PM | Share with client (magic link) |
| POST | `/tenant/projects/:id/documents/files/:fileId/resend-link` | Admin/PM | Resend magic link email |
| GET | `/tenant/projects/:id/documents/files/:fileId/permissions` | Admin/PM | Get file-level role permission overrides |
| POST | `/tenant/projects/:id/documents/files/:fileId/permissions` | Admin/PM | Set a role's permission override on a file |
| GET | `/tenant/projects/:id/members` | Tenant JWT | List project members grouped by user (with roles) |
| POST | `/tenant/projects/:id/members` | Admin/PM | Add a role assignment to a user |
| DELETE | `/tenant/projects/:id/members/:memberId` | Admin/PM | Remove one role assignment |
| DELETE | `/tenant/projects/:id/members/:userId/all` | Admin/PM | Remove all role assignments for a user |
| GET | `/tenant/projects/:id/clients` | Admin/PM | List client invitations |
| POST | `/tenant/projects/:id/clients/invite` | Admin/PM | Invite client (creates account + sends email) |
| DELETE | `/tenant/projects/:id/clients/:invitationId` | Admin/PM | Revoke client invitation |
| GET | `/tenant/projects/:id/audit` | Admin/PM | Query permission audit log (with filters) |
| GET | `/tenant/projects/:id/audit/export/csv` | Admin/PM | Export audit log as CSV |
| GET | `/tenant/projects/:id/audit/export/pdf` | Admin/PM | Export audit log as PDF |
| GET | `/public/review/:token` | Public | Get magic-link review data (consultant/client) |
| POST | `/public/review/:token` | Public | Submit magic-link review decision |

> Permission levels VIEWER+ / FULL refer to the resolved role-based permission for the target folder or file (see [ADR-022](docs/technical-decisions.md#adr-022)).

Admin console routes require: `Authorization: Bearer <admin_token>`  
Tenant portal routes require: `Authorization: Bearer <tenant_token>`

---

## Infrastructure

The `terraform/` directory contains a complete Terraform configuration that provisions the full AWS production environment:

- **Networking** — VPC, public/private/database subnets, NAT Gateway, S3 VPC Gateway Endpoint
- **Compute** — ECS Fargate cluster with three services (backend, admin frontend, tenant portal)
- **Database** — RDS PostgreSQL 16 with enhanced monitoring and automated backups
- **Load Balancer** — ALB with wildcard ACM certificate and host-based routing
- **Registry** — ECR repositories for all three container images
- **Secrets** — SSM Parameter Store (SecureString) for JWT secret and database credentials
- **Storage** — S3 bucket with server-side encryption and CORS
- **DNS** — Optional Route53 A records and ACM DNS validation

See [`terraform/README.md`](terraform/README.md) for the full deployment guide.

---

## Documentation

| Document | Location |
|----------|----------|
| Architecture Decision Records | [`docs/technical-decisions.md`](docs/technical-decisions.md) |
| SSO Migration Guide | [`docs/sso-migration.md`](docs/sso-migration.md) |
| API Swagger (OpenAPI 3.0) | [`docs/api/swagger.yaml`](docs/api/swagger.yaml) |
| Architecture Overview | [`docs/architecture/overview.md`](docs/architecture/overview.md) |
| Infrastructure (Terraform) | [`terraform/README.md`](terraform/README.md) |

---

## Authentication

### Admin Console
Local email/password with JWT. Restricted to Xovo Systems staff.  
**Future plan:** SSO via Xovo Systems Microsoft Entra ID (Azure AD) — see [`docs/sso-migration.md`](docs/sso-migration.md).

### Tenant Portal
Single deployment serves all tenants. At login, the domain part of the user's email (e.g. `argofacade.com` from `admin@argofacade.com`) is matched against the `domain` column of the `tenants` table to identify and authenticate the user. No per-tenant deployment or slug configuration required.

---

## Development Commands

### Backend

```bash
cd backend
npm run dev              # Start dev server (ts-node-dev, hot-reload)
npm run build            # Compile TypeScript
npm run db:generate      # Generate SQL migration from schema changes
npm run db:migrate       # Apply pending migrations to the database
npm run db:studio        # Open Drizzle Studio (visual DB browser)
npm run db:seed          # Re-run the database seeder (idempotent)
```

### Admin Frontend

```bash
cd frontend
npm run dev              # Start Next.js dev server (port 3000)
npm run type-check       # TypeScript type checking (no emit)
npm run lint             # ESLint
```

### Tenant Portal

```bash
cd tenant-app
npm run dev              # Start Next.js dev server (port 3002)
npm run type-check       # TypeScript type checking (no emit)
npm run lint             # ESLint
```

---

## Roadmap

- [x] Admin console with local auth
- [x] Tenant management (CRUD, status control, detail panel)
- [x] Edit tenant admin credentials from admin console
- [x] Pricing plan management (INR currency)
- [x] Role management (system + custom roles)
- [x] Tenant portal — Phase 1: Project management
- [x] Email-domain-based tenant identification (single tenant-app deployment)
- [x] Per-tenant PostgreSQL schema provisioning
- [x] Tenant branding (logo + primary colour) applied in portal
- [x] Tenant portal — Phase 2: Employee masters (admin + HR Manager RBAC)
- [ ] Tenant portal — Phase 3: Role masters (tenant-side UI)
- [x] Tenant portal — Phase 4: Task management (admin + PM RBAC)
- [x] Tenant portal — Phase 5: Document store (S3 presigned upload/download/preview, folder templates, document types, tags)
- [x] Tenant portal — Phase 6: Document approval workflow (DESIGN + FINANCE state machines, PM/SA/FM/Consultant/Client stages, magic-link external review, versioning, restore)
- [x] Tenant portal — Phase 7: Role-based document permissions (4-level: NOT_SET/NONE/VIEWER/FULL, inheritance, push-down, audit log with CSV/PDF export, client invitation flow, first-login password change)
- [x] AWS infrastructure — Terraform IaC (ECS Fargate + RDS + ALB + S3 + SSM + ECR + CloudWatch)
- [ ] Admin console: document tags management page
- [ ] Admin console: template folder permission grid
- [ ] Tenant portal — Phase 3: Role masters (tenant-side UI)
- [ ] SSO via Xovo Systems Azure AD
- [ ] Razorpay billing integration
- [ ] Rate limiting on auth endpoints
- [ ] Central magic-token index table (O(1) lookup, replaces full tenant-schema scan)

---

*Archline © 2026 Xovo Systems. All rights reserved.*
