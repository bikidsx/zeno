import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/db/schema";

/**
 * Shared Postgres pool. Better Auth uses this pool directly (its built-in
 * migrator manages the auth tables); Drizzle uses it for the app tables.
 * A single pool is reused across HMR reloads in dev.
 */

function connectionString(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set. Start Postgres (docker compose up -d db) and set DATABASE_URL."
    );
  }
  return url;
}

const g = globalThis as unknown as { __e2ePool?: Pool };
export const pool: Pool =
  g.__e2ePool ?? (g.__e2ePool = new Pool({ connectionString: connectionString() }));

export const db = drizzle(pool, { schema });
export { schema };
