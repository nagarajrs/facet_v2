# Facet v2

> Enterprise SaaS platform for architectural firms — people and project management.  
> Developed by **Xovo Systems**.

---

## Overview

Facet v2 is a multi-tenant, cloud-hosted SaaS product purpose-built for architectural firms. It provides tools for managing people (staff, roles, capacity) and projects (phases, deliverables, scheduling).

This repository contains the **Admin Console** — a Xovo Systems internal tool used to onboard tenants (firms) and manage subscription pricing.

---

## Architecture

| Layer | Technology |
|-------|-----------|
| Frontend | Next.js 15 (App Router), TypeScript, Tailwind CSS |
| Backend | Node.js, Express 4, TypeScript |
| ORM | Prisma 5 |
| Database | PostgreSQL 16 (local: Docker, production: AWS RDS) |
| Auth | JWT + bcrypt (SSO via Xovo Systems IdP — planned) |
| Deployment | Docker containers (frontend + backend) + AWS RDS |

For full architecture details see [`docs/architecture/overview.md`](docs/architecture/overview.md).

---

## Project Structure

```
Facet_v2/
├── backend/                  # Express REST API
│   ├── prisma/
│   │   ├── schema.prisma     # Database schema
│   │   └── seed.ts           # Initial data (admin + pricing plans)
│   ├── src/
│   │   ├── config/           # Environment variables, Prisma client
│   │   ├── controllers/      # Route handler functions
│   │   ├── middleware/        # Auth (JWT), error handling
│   │   ├── routes/            # Express routers
│   │   ├── services/          # Business logic
│   │   ├── types/             # Shared TypeScript types
│   │   ├── app.ts             # Express app factory
│   │   └── server.ts          # HTTP server + graceful shutdown
│   └── Dockerfile
├── frontend/                 # Next.js admin console
│   ├── src/
│   │   ├── app/               # App Router pages and layouts
│   │   │   ├── login/         # Login page
│   │   │   └── dashboard/     # Protected dashboard pages
│   │   ├── components/        # Reusable React components
│   │   │   ├── layout/        # Sidebar, Header, Watermark
│   │   │   ├── tenants/       # Tenant table, modals
│   │   │   └── pricing/       # Pricing cards, modals
│   │   ├── lib/               # API client, auth helpers, utils
│   │   ├── middleware.ts       # Next.js Edge Middleware (route guard)
│   │   └── types/             # Shared TypeScript types
│   └── Dockerfile
├── docs/
│   ├── technical-decisions.md  # Architecture Decision Records (ADRs)
│   ├── sso-migration.md        # Step-by-step guide to migrate to SSO
│   ├── api/
│   │   └── swagger.yaml        # OpenAPI 3.0 specification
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
```

Edit `.env` if you want to change default passwords or ports.

### 2. Start all services

```bash
docker compose up --build
```

This starts:
- **PostgreSQL** on `localhost:5432`
- **Backend API** on `localhost:3001`
- **Frontend** on `localhost:3000`

### 3. Run database migrations and seed (first time only)

```bash
docker compose exec backend npm run prisma:migrate:dev
docker compose exec backend npm run prisma:seed
```

### 4. Open the admin console

Navigate to **http://localhost:3000**

**Default credentials:**

| Field | Value |
|-------|-------|
| Email | `admin@xovosystems.com` |
| Password | `Admin@Xovo2024!` |

> ⚠️ Change the default password immediately in any non-local environment.

---

## API

The REST API is documented as an interactive Swagger UI served directly by the backend:

🌐 **Swagger UI (local):** [`http://localhost:3001/api/docs`](http://localhost:3001/api/docs)

📄 **Raw spec:** [`docs/api/swagger.yaml`](docs/api/swagger.yaml)

**Base URL (local):** `http://localhost:3001/api`

### Endpoints

| Method | Path | Description |
|--------|------|-------------|
| POST | `/auth/login` | Admin login (returns JWT) |
| POST | `/auth/logout` | Stateless logout |
| GET | `/auth/me` | Get current admin profile |
| GET | `/tenants` | List tenants (paginated, searchable) |
| POST | `/tenants` | Create a tenant |
| GET | `/tenants/:id` | Get a single tenant |
| PUT | `/tenants/:id` | Update a tenant |
| PATCH | `/tenants/:id/status` | Change tenant lifecycle status |
| DELETE | `/tenants/:id` | Delete a tenant |
| GET | `/pricing` | List pricing plans |
| POST | `/pricing` | Create a pricing plan |
| GET | `/pricing/:id` | Get a single plan |
| PUT | `/pricing/:id` | Update a plan |
| PATCH | `/pricing/:id/deactivate` | Soft-delete a plan |
| DELETE | `/pricing/:id` | Hard-delete (only if no tenants) |
| POST | `/upload/logo` | Upload tenant logo image → returns S3 URL |
| GET | `/roles` | List all roles (system + custom) |
| POST | `/roles` | Create a custom role |
| GET | `/roles/:id` | Get a single role |
| PUT | `/roles/:id` | Update a role |
| DELETE | `/roles/:id` | Delete a custom role (system roles protected) |

All protected endpoints require: `Authorization: Bearer <token>`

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

Currently using local email/password with JWT. The admin console is restricted to Xovo Systems staff.

**Future plan:** SSO via Xovo Systems Microsoft Entra ID (Azure AD).  
See the step-by-step migration guide at [`docs/sso-migration.md`](docs/sso-migration.md).

---

## Development Commands

### Backend

```bash
cd backend
npm run dev              # Start dev server (ts-node-dev, hot-reload)
npm run build            # Compile TypeScript
npm run prisma:studio    # Open Prisma Studio (visual DB browser)
npm run prisma:seed      # Re-run the database seeder
```

### Frontend

```bash
cd frontend
npm run dev              # Start Next.js dev server
npm run type-check       # TypeScript type checking (no emit)
npm run lint             # ESLint
```

---

## Roadmap

- [x] Admin console with local auth
- [x] Tenant management (CRUD, status control)
- [x] Pricing plan management
- [ ] SSO via Xovo Systems Azure AD
- [ ] Tenant user management
- [ ] Stripe billing integration
- [ ] Project management module
- [ ] People management module

---

*Facet v2 © 2026 Xovo Systems. All rights reserved.*
