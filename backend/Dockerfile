# =============================================================================
# backend/Dockerfile
# Multi-stage Dockerfile for the Facet backend (Express + TypeScript).
#
# Stages:
#   base        – Common Node.js base with dependencies installed.
#   development – Runs ts-node-dev for hot-reloading (used in docker-compose).
#   builder     – Compiles TypeScript to JavaScript.
#   production  – Lean final image running compiled JS only.
# =============================================================================

# ── Base stage ────────────────────────────────────────────────────────────────
FROM node:20-alpine AS base

# Install only the OS packages needed by Prisma's query engine
RUN apk add --no-cache openssl

WORKDIR /app

# Copy package manifests and install all dependencies
COPY package*.json ./
RUN npm ci

# Copy Prisma schema so the client can be generated
COPY prisma ./prisma/

# Generate the Prisma client (must be done after npm ci)
RUN npx prisma generate

# ── Development stage ─────────────────────────────────────────────────────────
FROM base AS development

# Copy full source for ts-node-dev to watch
COPY . .

EXPOSE 3001

CMD ["npm", "run", "dev"]

# ── Builder stage ─────────────────────────────────────────────────────────────
FROM base AS builder

# Copy source and compile
COPY . .
RUN npm run build

# Copy non-TypeScript assets that are not emitted by tsc.
# swagger.yaml is loaded at runtime via fs.readFileSync — it must exist
# in the dist directory alongside the compiled JavaScript.
RUN mkdir -p dist/docs && cp src/docs/swagger.yaml dist/docs/swagger.yaml

# ── Production stage ──────────────────────────────────────────────────────────
FROM node:20-alpine AS production

RUN apk add --no-cache openssl

WORKDIR /app

# Install only production dependencies
COPY package*.json ./
RUN npm ci --omit=dev

# Copy Prisma schema + generated client from builder
COPY --from=builder /app/prisma ./prisma/
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma/

# Copy compiled JavaScript
COPY --from=builder /app/dist ./dist/

EXPOSE 3001

# Run migrations then start the server
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/server.js"]
