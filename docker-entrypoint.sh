#!/usr/bin/env sh
# ─────────────────────────────────────────────────────────────────────────────
#  Zeno container entrypoint: apply DB migrations, then start the app.
#  Auth tables (Better Auth) are created first, then the app tables (Drizzle).
#  App tables reference userId as a plain text column (no hard FK), so ordering
#  is not strict — but this order is the safe one.
# ─────────────────────────────────────────────────────────────────────────────
set -e

echo "▶ Zeno: applying Better Auth migrations…"
bunx @better-auth/cli@latest migrate -y || {
  echo "  (auth migrate reported an issue — continuing; tables may already exist)"
}

echo "▶ Zeno: pushing Drizzle schema (app tables)…"
bun run db:push

echo "▶ Zeno: starting server on :3000"
exec "$@"
