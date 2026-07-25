# ─────────────────────────────────────────────────────────────────────────────
#  Zeno — application image
#
#  Based on the official Playwright image so the authoring agent can launch a
#  real Chromium on the host side (browsers + system deps preinstalled). Bun is
#  added for install/build/migrate/start. Keep the Playwright tag in sync with
#  the `playwright` version in package.json.
# ─────────────────────────────────────────────────────────────────────────────
FROM mcr.microsoft.com/playwright:v1.62.0-noble AS base

# Bun (package manager + runtime for scripts).
RUN npm install -g bun@latest
WORKDIR /app

# ── Dependencies (cached layer) ──────────────────────────────────────────────
FROM base AS deps
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

# ── Build ────────────────────────────────────────────────────────────────────
FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Next.js production build (routes are dynamic; no DB needed at build time).
RUN bun run build

# ── Runtime ──────────────────────────────────────────────────────────────────
FROM base AS runner
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

# App + built artifacts + full deps (drizzle-kit is needed at boot for migrations).
COPY --from=build /app ./

COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

EXPOSE 3000
ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["bun", "run", "start"]
