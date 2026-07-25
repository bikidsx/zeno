import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
  // Auth tables (user/session/account/verification) are owned by Better Auth's
  // migrator — don't let drizzle-kit try to drop them.
  tablesFilter: [
    "projects",
    "provider_keys",
    "user_settings",
    "github_connections",
    "runs",
    "sandboxes",
  ],
});
