# =============================================================================
# Dockerfile — Archline Tenant Portal (Next.js)
# Multi-stage build: development (hot-reload) and production (optimised).
# =============================================================================

# ── Base ──────────────────────────────────────────────────────────────────────
FROM node:20-alpine AS base
WORKDIR /app
COPY package*.json ./

# ── Development ───────────────────────────────────────────────────────────────
FROM base AS development
RUN npm install
COPY . .
EXPOSE 3002
CMD ["npm", "run", "dev"]

# ── Builder ───────────────────────────────────────────────────────────────────
FROM base AS builder
RUN npm ci
COPY . .

# NEXT_PUBLIC_ vars must be available at build time so they are inlined
ARG NEXT_PUBLIC_API_URL=http://localhost:3001
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL

RUN npm run build

# ── Production ────────────────────────────────────────────────────────────────
FROM node:20-alpine AS production
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static

EXPOSE 3002
# HOSTNAME is forced here (not via task-def environment) because AWS Fargate
# injects its own HOSTNAME (the task's EC2-internal DNS name) into the
# container's environment, which otherwise shadows any HOSTNAME set via ECS's
# "environment" list and makes Next bind to an address the localhost-based
# container healthcheck can't reach. An inline shell assignment always wins.
CMD ["sh", "-c", "HOSTNAME=0.0.0.0 node server.js"]
