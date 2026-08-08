# =============================================================================
# frontend/Dockerfile
# Multi-stage Dockerfile for the Archline Next.js frontend.
#
# Stages:
#   deps        – Install node_modules (cached layer).
#   development – Next.js dev server with hot-reload.
#   builder     – Production build (next build).
#   production  – Lean standalone server image.
# =============================================================================

# ── Dependencies ──────────────────────────────────────────────────────────────
FROM node:20-alpine AS deps

WORKDIR /app

COPY package*.json ./
RUN npm install
RUN npm ci

# ── Development ───────────────────────────────────────────────────────────────
FROM deps AS development

# Copy full source for the dev server to watch
COPY . .

EXPOSE 3000

CMD ["npm", "run", "dev"]

# ── Builder ───────────────────────────────────────────────────────────────────
FROM deps AS builder

COPY . .

# NEXT_PUBLIC_ vars must be available at build time so they are inlined
ARG NEXT_PUBLIC_API_URL=http://localhost:3001
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL

RUN npm run build

# ── Production ────────────────────────────────────────────────────────────────
FROM node:20-alpine AS production

WORKDIR /app

ENV NODE_ENV=production

# The standalone output only needs these three directories
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public

EXPOSE 3000

# next/standalone includes its own server.js entrypoint.
# HOSTNAME is forced here (not via task-def environment) because AWS Fargate
# injects its own HOSTNAME (the task's EC2-internal DNS name) into the
# container's environment, which otherwise shadows any HOSTNAME set via ECS's
# "environment" list and makes Next bind to an address the localhost-based
# container healthcheck can't reach. An inline shell assignment always wins.
CMD ["sh", "-c", "HOSTNAME=0.0.0.0 node server.js"]
