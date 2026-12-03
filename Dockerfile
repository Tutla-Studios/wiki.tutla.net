# syntax=docker/dockerfile:1
# Hardened image for wiki.tutla.net (Next.js 15, `next start`).
# Coolify: set the build pack to "Dockerfile" (instead of Nixpacks), port 3000.

ARG NODE_IMAGE=node:24-alpine

# ── deps: install exactly what the lockfile says, no install scripts ──────────
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund

# ── build ─────────────────────────────────────────────────────────────────────
FROM ${NODE_IMAGE} AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
ARG NEXT_PUBLIC_BASE_URL=https://wiki.tutla.net
ENV NEXT_PUBLIC_BASE_URL=${NEXT_PUBLIC_BASE_URL}
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# GITHUB_TOKEN (optional, only needed to pre-render private synced repos) is
# passed as a BuildKit secret so it never lands in an image layer or history:
#   docker build --secret id=github_token,env=GITHUB_TOKEN .
RUN --mount=type=secret,id=github_token \
    if [ -f /run/secrets/github_token ]; then export GITHUB_TOKEN="$(cat /run/secrets/github_token)"; fi; \
    npm run build \
 && npm prune --omit=dev --ignore-scripts --no-audit --no-fund \
 && rm -rf .next/cache

# ── runtime: non-root, no package managers, no download tools ─────────────────
FROM ${NODE_IMAGE} AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

# A shell-dropping exploit's usual next step is `curl|wget ... | sh`.
# Remove what we don't need so that step fails: npm/npx/corepack and
# busybox's network applets.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
           /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
           /opt/yarn* /usr/local/bin/yarn /usr/local/bin/yarnpkg \
 && rm -f /usr/bin/wget /usr/bin/nc /usr/bin/ftpget /usr/bin/ftpput /usr/bin/tftp /usr/bin/telnet /usr/bin/ssl_client

# App code is owned by root and read-only for the app user, so an attacker
# running as `node` can't modify the server. Only .next is writable (ISR cache).
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/next.config.mjs ./next.config.mjs
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/public ./public
COPY --from=build /app/content ./content
COPY --from=build --chown=node:node /app/.next ./.next

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/robots.txt').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

CMD ["node", "node_modules/next/dist/bin/next", "start"]
