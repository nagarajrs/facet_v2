# =============================================================================
# backend/Dockerfile
# Multi-stage Dockerfile for the Archline backend (Express + TypeScript).
#
# Stages:
#   base        – Common Node.js base with dependencies installed.
#   development – Runs ts-node-dev for hot-reloading (used in docker-compose).
#   builder     – Compiles TypeScript to JavaScript.
#   production  – Lean final image running compiled JS only.
#
# Drizzle notes:
#   - No code generation step required (unlike Prisma's `prisma generate`).
#   - Migration files in drizzle/migrations/ are copied into the image so
#     `drizzle-kit migrate` can apply them on container startup.
# =============================================================================

# ── Base stage ────────────────────────────────────────────────────────────────
FROM node:20-alpine AS base

WORKDIR /app

# Copy package manifests and install all dependencies
COPY package*.json ./
RUN npm ci

# ── Development stage ─────────────────────────────────────────────────────────
FROM base AS development

# Copy full source for ts-node-dev to watch
COPY . .

EXPOSE 3001

CMD ["npm", "run", "dev"]

# ── Builder stage ─────────────────────────────────────────────────────────────
FROM base AS builder

COPY . .

# Compile TypeScript → JavaScript
RUN npm run build

# Copy non-TypeScript assets that tsc does not emit.
# swagger.yaml is loaded at runtime via fs.readFileSync — must exist in dist/.
RUN mkdir -p dist/docs && cp src/docs/swagger.yaml dist/docs/swagger.yaml

# ── Production stage ──────────────────────────────────────────────────────────
FROM node:20-alpine AS production

WORKDIR /app

# Production dependencies only, plus drizzle-kit — the startup CMD below runs
# `drizzle-kit migrate`, and npx cannot resolve it from drizzle.config.ts's
# require context if it's only installed on-demand into npx's own cache.
COPY package*.json ./
RUN npm ci --omit=dev && npm install --no-save drizzle-kit@^0.31.0

# Copy migration files — needed by `drizzle-kit migrate` on startup
COPY --from=builder /app/drizzle ./drizzle/

# Copy drizzle config — needed by drizzle-kit to locate migration files
COPY --from=builder /app/drizzle.config.ts ./

# Copy compiled JavaScript
COPY --from=builder /app/dist ./dist/

EXPOSE 3001

# Apply pending migrations then start the server
CMD ["sh", "-c", "npx drizzle-kit migrate && node dist/server.js"]
