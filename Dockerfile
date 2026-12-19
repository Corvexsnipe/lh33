# syntax=docker/dockerfile:1
# Coolify / generic Docker build for LUMA HEARTS - single-container app.
# The Express API and the Next.js frontend run inside ONE container:
# Next.js serves the site on :3000 and proxies /api/* to the API on
# 127.0.0.1:4000 (see rewrites in frontend/next.config.ts).
# Debian slim (not alpine) so sharp and mysql2 use glibc builds.
# Build context is the repository root (npm workspaces).

FROM node:20-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci

FROM node:20-bookworm-slim AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci --workspace=luma-hearts-backend --include-workspace-root=false --omit=dev

FROM node:20-bookworm-slim AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# NEXT_PUBLIC_API_URL is inlined at build time; /api keeps calls same-origin.
ARG NEXT_PUBLIC_API_URL=/api
ARG BACKEND_INTERNAL_URL=http://127.0.0.1:4000
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL BACKEND_INTERNAL_URL=$BACKEND_INTERNAL_URL
RUN mkdir -p frontend/public && npm run build

FROM node:20-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
# Uploaded media lives in MySQL. Next.js still uses a disposable local cache.

# API under /app/api (Express, production deps only).
COPY backend/package.json ./api/package.json
COPY --from=prod-deps /app/node_modules ./api/node_modules
COPY --from=builder /app/backend/dist ./api/dist
COPY backend/migrations ./api/migrations
COPY backend/scripts ./api/scripts

# Web under /app/web (Next.js standalone output, self-contained).
COPY --chown=node:node --from=builder /app/frontend/.next/standalone ./web/
COPY --chown=node:node --from=builder /app/frontend/.next/static ./web/frontend/.next/static
COPY --chown=node:node --from=builder /app/frontend/public ./web/frontend/public
COPY scripts/start-production.js ./scripts/start-production.js

EXPOSE 3000
# The healthcheck goes through the frontend -> API rewrite, so it verifies both.
HEALTHCHECK --interval=30s --timeout=5s --start-period=120s \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

USER node
CMD ["node", "scripts/start-production.js"]
