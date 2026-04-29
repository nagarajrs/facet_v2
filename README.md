# Facet v2

> Enterprise SaaS platform for architectural firms — people and project management.  
> Developed by **Xovo Systems**.

---

## Overview

Facet v2 is a multi-tenant, cloud-hosted SaaS product purpose-built for architectural firms. It provides tools for managing people (staff, roles, capacity) and projects (phases, deliverables, scheduling).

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
| File Storage | AWS S3 (tenant logos + project documents) — single bucket, IAM role auth, presigned URLs for direct client upload/download |
| Deployment | Docker containers + AWS RDS |

For full architecture details see [`docs/architecture/overview.md`](docs/architecture/overview.md).

---

## Project Structure

```
Facet_v2/
├── backend/                    # Express REST API
│   ├── src/
│   │   ├── config/             # Environment, database client, S3
│   │   ├── controllers/        # Route handler functions
│   │   ├── db/                 # Drizzle schema, tenant schema, seed
│   │   ├── docs/               # swagger.yaml (served at /api/docs)
│   │   ├── middleware/         # Auth (JWT), error handling
│   │   ├── routes/             # Express routers
│   │   ├── services/           # Business logic
│   │   ├── types/              # Shared TypeScript types
│   │   ├── app.ts              # Express app factory
│   │   └── server.ts           # HTTP server + graceful shutdown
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
│   │   │   └── dashboard/      # Protected portal pages
│   │   │       ├── projects/       # Project management
│   │   │       │   └── [id]/
│   │   │       │       └── documents/  # S3 document store per project
│   │   │       ├── documents/      # Documents hub (browse all projects' file stores)
│   │   │       ├── employees/      # Employee masters
│   │   │       ├── roles/          # Role masters (coming soon)
│   │   │       └── timeline/       # Timeline (coming soon)
│   │   ├── components/         # Reusable components (layout, projects)
│   │   ├── context/            # TenantContext (branding, config)
│   │   ├── lib/                # API client, auth helpers
│   │   └── types/              # TypeScript types
│   └── Dockerfile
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

Edit `.env` if you want to change default passwords or ports.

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

> If plans already exist in your database with `currency = 'USD'`, update them manually:
> ```sql
> UPDATE pricing_plans SET currency = 'INR' WHERE currency = 'USD';
> ```

### 4. Open the admin console

Navigate to **http://localhost:3000**

**Default admin credentials:**

| Field | Value |
|-------|-------|
| Email | `admin@xovosystems.com` |
| Password | `Admin@Xovo2024!` |

> ⚠️ Change the default password immediately in any non-local environment.

### 5. Open the tenant portal

Navigate to **http://localhost:3002**

Log in with the email and password set for a tenant's admin user when the tenant was created. The portal identifies the tenant from the domain part of the email address (e.g. logging in with `admin@argofacade.com` loads the `argofacade.com` tenant).

---

## API

The REST API is documented as an interactive Swagger UI served directly by the backend:

🌐 **Swagger UI (local):** [`http://localhost:3001/api/docs`](http://localhost:3001/api/docs)

📄 **Raw spec:** [`docs/api/swagger.yaml`](docs/api/swagger.yaml)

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
| GET | `/tenant/config/by-domain/:domain` | Public | Fetch tenant branding by email domain |
| GET | `/tenant/dashboard/summary` | Tenant JWT | Dashboard aggregate counts |
| GET | `/tenant/users` | Tenant JWT | List active users in the tenant |
| GET | `/tenant/projects` | Tenant JWT | List projects (paginated, searchable) |
| POST | `/tenant/projects` | Tenant JWT | Create a project |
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
| GET | `/tenant/projects/:id/documents/folders` | canView | List project folders |
| POST | `/tenant/projects/:id/documents/folders` | canUpload | Create folder (optionally seed from template) |
| GET | `/tenant/projects/:id/documents/files` | canView | List project files |
| POST | `/tenant/projects/:id/documents/files/upload` | canUpload | Request presigned S3 upload URL |
| POST | `/tenant/projects/:id/documents/files/:fileId/confirm` | canUpload | Confirm upload complete |
| GET | `/tenant/projects/:id/documents/files/:fileId/download` | canDownload | Get presigned S3 download URL |
| DELETE | `/tenant/projects/:id/documents/files/:fileId` | canUpload | Delete a file |
| GET | `/tenant/projects/:id/members` | Tenant JWT | List document-access members |
| POST | `/tenant/projects/:id/members` | Admin/PM | Add a member |
| PUT | `/tenant/projects/:id/members/:memberId` | Admin/PM | Update member permissions |
| DELETE | `/tenant/projects/:id/members/:memberId` | Admin/PM | Remove a member |

Admin console routes require: `Authorization: Bearer <admin_token>`  
Tenant portal routes require: `Authorization: Bearer <tenant_token>`

---

## Documentation

| Document | Location |
|----------|----------|
| Architecture Decision Records | [`docs/technical-decisions.md`](docs/technical-decisions.md) |
| SSO Migration Guide | [`docs/sso-migration.md`](docs/sso-migration.md) |
| API Swagger (OpenAPI 3.0) | [`docs/api/swagger.yaml`](docs/api/swagger.yaml) |
| Architecture Overview | [`docs/architecture/overview.md`](docs/architecture/overview.md) |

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
- [ ] Tenant portal — Phase 3: Role masters (tenant-side)
- [x] Tenant portal — Phase 4: Task management (admin + PM RBAC)
- [x] Tenant portal — Phase 5: Document store (S3 presigned upload/download, folder templates, per-project access control)
- [x] Tenant portal — Phase 6: Documents hub (cross-project file browser in sidebar) + folder template picker on project create
- [ ] SSO via Xovo Systems Azure AD
- [ ] Razorpay billing integration

---

*Facet v2 © 2026 Xovo Systems. All rights reserved.*
