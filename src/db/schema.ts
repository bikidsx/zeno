import {
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/**
 * Application tables (Drizzle). Auth tables (user/session/account/verification)
 * are managed separately by Better Auth's own migrator against the same Postgres.
 *
 * `userId` is a soft reference to Better Auth's `user.id` (text). Every row is
 * scoped by userId — enforce ownership in every query/route (multi-tenant).
 */

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
};

/** A test project owned by a user. May be linked to a GitHub repo. */
export const projects = pgTable(
  "projects",
  {
    id: id(),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    baseUrl: text("base_url").notNull().default(""),
    // Optional link to a connected GitHub repo (see github_connections).
    repoConnectionId: text("repo_connection_id"),
    // Encrypted .env contents injected into the sandbox dev server (AES-256-GCM).
    encryptedEnv: text("encrypted_env"),
    // How to start the app in the sandbox (e.g. "npm run dev").
    startCommand: text("start_command"),
    // Where specs live in the repo (e.g. "tests" or "e2e").
    testDir: text("test_dir").notNull().default("tests"),
    ...timestamps,
  },
  (t) => [index("projects_user_idx").on(t.userId)]
);

/** Per-user, per-provider model API key (encrypted at rest). */
export const providerKeys = pgTable(
  "provider_keys",
  {
    id: id(),
    userId: text("user_id").notNull(),
    provider: text("provider").notNull(), // "openai" | "google"
    // AES-256-GCM ciphertext (see lib/crypto). Never store plaintext.
    encryptedKey: text("encrypted_key").notNull(),
    baseUrl: text("base_url"),
    defaultModel: text("default_model"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("provider_keys_user_provider_idx").on(t.userId, t.provider),
  ]
);

/** Per-user active model selection. */
export const userSettings = pgTable("user_settings", {
  userId: text("user_id").primaryKey(),
  activeProvider: text("active_provider"),
  activeModel: text("active_model"),
  ...timestamps,
});

/** A connected GitHub repository. GitHub OAuth token lives in the auth account row. */
export const githubConnections = pgTable(
  "github_connections",
  {
    id: id(),
    userId: text("user_id").notNull(),
    repoFullName: text("repo_full_name").notNull(), // "owner/name"
    defaultBranch: text("default_branch").notNull().default("main"),
    ...timestamps,
  },
  (t) => [
    index("github_connections_user_idx").on(t.userId),
    uniqueIndex("github_connections_user_repo_idx").on(t.userId, t.repoFullName),
  ]
);

/** A suite run and its parsed results. */
export const runs = pgTable(
  "runs",
  {
    id: id(),
    userId: text("user_id").notNull(),
    projectId: text("project_id").notNull(),
    branch: text("branch"),
    status: text("status").notNull().default("running"), // running|passed|failed|error
    summary: jsonb("summary"),
    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    index("runs_user_idx").on(t.userId),
    index("runs_project_idx").on(t.projectId),
  ]
);

/** Docker sandbox lifecycle state (per authoring session). */
export const sandboxes = pgTable(
  "sandboxes",
  {
    id: id(),
    userId: text("user_id").notNull(),
    projectId: text("project_id").notNull(),
    containerId: text("container_id"),
    status: text("status").notNull().default("pending"), // pending|starting|ready|stopped|error
    branch: text("branch"),
    appUrl: text("app_url"),
    lastActiveAt: timestamp("last_active_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    ...timestamps,
  },
  (t) => [index("sandboxes_user_idx").on(t.userId)]
);
