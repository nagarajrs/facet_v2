# Architecture Overview — Facet v2

**Product:** Facet v2 — Enterprise SaaS for Architectural Firms  
**Owner:** Xovo Systems  
**Last updated:** 2026-04-28

---

## High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        Internet / Browser                        │
└────────────────────────────┬────────────────────────────────────┘
                             │ HTTPS
                             ▼
┌─────────────────────────────────────────────────────────────────┐
│                    AWS Application Load Balancer                  │
│              (TLS termination, routing by path/domain)           │
└──────────────┬──────────────────────────┬───────────────────────┘
               │                          │
    /  (admin) │               /api/* (backend)
               ▼                          ▼
┌─────────────────────┐      ┌────────────────────────┐
│  Frontend Container │      │  Backend Container     │
│  Next.js 15         │      │  Express + TypeScript  │
│  Port 3000          │◄────►│  Port 3001             │
│                     │      │  Prisma ORM            │
└─────────────────────┘      └───────┬────────┬───────┘
                                     │ SQL    │ S3
                                     │(TLS)   │(IAM role)
                                     ▼        ▼
                          ┌──────────────┐  ┌──────────────────┐
                          │  AWS RDS     │  │  AWS S3          │
                          │  PostgreSQL  │  │  Tenant logos    │
                          │  Multi-AZ    │  │  (public bucket) │
                          └──────────────┘  └──────────────────┘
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
- Renders the Xovo Systems admin console UI
- Enforces route protection via Next.js Edge Middleware
- Communicates with the backend exclusively via the REST API
- Displays the Xovo Systems watermark on all authenticated pages

### Backend Container (`facet-backend`)

| Property | Value |
|----------|-------|
| Base image | `node:20-alpine` |
| Framework | Express 4 |
| Language | TypeScript (compiled to JS) |
| ORM | Prisma 5 |
| Port | 3001 |

**Responsibilities:**
- Exposes the REST API (`/api/*`)
- Validates requests using `express-validator`
- Manages auth (JWT issuance and verification)
- Executes database operations via Prisma
- Runs database migrations on container startup (production)

### Database (AWS RDS)

| Property | Value |
|----------|-------|
| Engine | PostgreSQL 16 |
| Local dev | Docker `postgres:16-alpine` |
| ORM | Prisma (schema-based migrations) |

---

## Data Model

```
┌──────────┐        ┌──────────────┐        ┌───────────────┐
│  Admin   │        │   Tenant     │        │  PricingPlan  │
│──────────│        │──────────────│        │───────────────│
│ id (PK)  │        │ id (PK)      │        │ id (PK)       │
│ email    │        │ name         │        │ name          │
│ password │        │ slug         │   ┌───►│ price         │
│ name     │        │ email        │   │    │ currency      │
│ createdAt│        │ phone        │   │    │ maxUsers      │
│ updatedAt│        │ address      │   │    │ maxProjects   │
└──────────┘        │ status       │   │    │ features      │
                    │ planId (FK)──┼───┘    │ isActive      │
                    │ createdAt    │        │ createdAt     │
                    │ updatedAt    │        │ updatedAt     │
                    └──────────────┘        └───────────────┘
```

- One `PricingPlan` → many `Tenants` (optional relationship)
- `Admin` table is separate from future `TenantUser` tables

---

## Authentication Flow (Current — Local JWT)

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
   │                       │                     │                    │
   │◄──── Store in cookie ─│                     │                    │
   │                       │                     │                    │
   │── GET /dashboard ─────►                     │                    │
   │  (Middleware checks   │                     │                    │
   │   cookie, allows)     │                     │                    │
   │◄──── Dashboard page ──│                     │                    │
```

---

## Authentication Flow (Future — SSO)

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

# 3. Start all services
docker compose up --build

# 4. Run database migrations + seed (first time only)
docker compose exec backend npm run prisma:migrate:dev
docker compose exec backend npm run prisma:seed

# 5. Open the admin console
open http://localhost:3000
# Login: admin@xovosystems.com / Admin@Xovo2024!
```

---

## Production Deployment (AWS)

### Recommended AWS Services

| Service | Purpose |
|---------|---------|
| ECS Fargate | Run frontend and backend containers (serverless) |
| ECR | Container image registry |
| RDS (PostgreSQL 16, Multi-AZ) | Production database |
| ALB | Load balancer + TLS termination |
| ACM | TLS certificates |
| Secrets Manager | Store `JWT_SECRET`, DB credentials |
| CloudWatch | Logs and metrics |

### Environment Variables (Production)

**Backend container (via Secrets Manager / ECS task definition):**
```
NODE_ENV=production
PORT=3001
DATABASE_URL=postgresql://...rds.amazonaws.com:5432/facet_db
JWT_SECRET=<from Secrets Manager>
JWT_EXPIRES_IN=8h
FRONTEND_URL=https://admin.facet.xovosystems.com
```

**Frontend container:**
```
NODE_ENV=production
NEXT_PUBLIC_API_URL=https://api.facet.xovosystems.com
```

> Note: `NEXT_PUBLIC_API_URL` is inlined at build time. Rebuild the frontend image if this value changes.

---

## Security Considerations

| Concern | Mitigation |
|---------|-----------|
| JWT secret exposure | Stored in AWS Secrets Manager; never in code or git |
| User enumeration | Login always returns "Invalid credentials" regardless of whether email exists |
| CORS | Backend allows only the configured `FRONTEND_URL` origin |
| SQL injection | Prisma uses parameterised queries — no raw SQL |
| Brute force | Rate limiting (to be added — see future improvements) |
| Container security | `node:20-alpine` minimal image; no root user |

---

## Future Improvements

- [ ] Rate limiting on `/api/auth/login` (e.g. express-rate-limit)
- [ ] SSO via Xovo Systems Microsoft Entra ID (see `docs/sso-migration.md`)
- [ ] Audit log table for all admin actions
- [ ] Tenant user management (separate from admin users)
- [ ] Stripe integration for subscription billing
- [ ] AWS CloudFront CDN for frontend assets
