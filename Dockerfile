# ============================================================
# Unified Dockerfile — builds frontend + backend into one image
# Build context: project root (.)
# Usage: docker build -t ai-gateway .
# ============================================================

# ── Stage 1: Frontend build ──────────────────────────────────
FROM node:22-alpine AS frontend-builder

RUN corepack enable && corepack prepare pnpm@latest --activate

WORKDIR /app/frontend

COPY frontend/package.json frontend/pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

COPY frontend/ .
RUN pnpm run build
# Output: /app/frontend/dist/

# ── Stage 2: Backend build ───────────────────────────────────
FROM node:22-alpine AS backend-builder

RUN corepack enable && corepack prepare pnpm@latest --activate

WORKDIR /app/backend

COPY backend/package.json backend/pnpm-lock.yaml backend/pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY backend/ .
RUN pnpm run build
# Output: /app/backend/dist/

# ── Stage 3: Production image ────────────────────────────────
FROM node:22-alpine AS runner

RUN corepack enable && corepack prepare pnpm@latest --activate

WORKDIR /app

ENV NODE_ENV=production

# Install production deps only
COPY backend/package.json backend/pnpm-lock.yaml backend/pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --prod && pnpm store prune

# Copy compiled backend
COPY --from=backend-builder /app/backend/dist ./dist

# Copy frontend static files → public/ (served by Fastify)
COPY --from=frontend-builder /app/frontend/dist ./public

# Non-root user
RUN addgroup -S appgroup && adduser -S appuser -G appgroup
USER appuser

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:3000/api/health || exit 1

CMD ["node", "dist/boot.js"]
