import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { githubConnections, projects } from "@/db/schema";
import { ensureProjectScaffold } from "@/lib/projects";
import { decryptSecret, encryptSecret } from "@/lib/crypto";

/**
 * Project registry in Postgres (per-user metadata). A project may link to a
 * connected GitHub repo. The on-disk runnable Playwright project (specs) is
 * managed by `projects.ts`, keyed by the project id.
 */

export type Project = typeof projects.$inferSelect;

export async function listProjects(userId: string): Promise<Project[]> {
  return db
    .select()
    .from(projects)
    .where(eq(projects.userId, userId))
    .orderBy(desc(projects.updatedAt));
}

/** Fetch a project, enforcing ownership. */
export async function getProject(
  userId: string,
  id: string
): Promise<Project | null> {
  const rows = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, id), eq(projects.userId, userId)))
    .limit(1);
  return rows[0] ?? null;
}

export async function createProject(
  userId: string,
  input: { name: string; baseUrl?: string; repoConnectionId?: string }
): Promise<Project> {
  // If linking a repo, verify the connection belongs to the user.
  if (input.repoConnectionId) {
    const conn = await db
      .select()
      .from(githubConnections)
      .where(
        and(
          eq(githubConnections.id, input.repoConnectionId),
          eq(githubConnections.userId, userId)
        )
      )
      .limit(1);
    if (!conn[0]) {
      throw new Error("Repo connection not found.");
    }
  }

  const [project] = await db
    .insert(projects)
    .values({
      userId,
      name: input.name.trim() || "Untitled",
      baseUrl: input.baseUrl?.trim() ?? "",
      repoConnectionId: input.repoConnectionId ?? null,
    })
    .returning();

  await ensureProjectScaffold(project.id, project.name, project.baseUrl);
  return project;
}

export async function deleteProject(
  userId: string,
  id: string
): Promise<boolean> {
  const res = await db
    .delete(projects)
    .where(and(eq(projects.id, id), eq(projects.userId, userId)))
    .returning({ id: projects.id });
  return res.length > 0;
}

/**
 * Update editable project settings. `envVars` is encrypted at rest:
 *   undefined → keep existing, "" → clear, value → replace.
 */
export async function updateProjectSettings(
  userId: string,
  id: string,
  patch: {
    name?: string;
    baseUrl?: string;
    envVars?: string;
    startCommand?: string;
    testDir?: string;
  }
): Promise<Project | null> {
  const current = await getProject(userId, id);
  if (!current) return null;

  const set: Partial<typeof projects.$inferInsert> = { updatedAt: new Date() };
  if (patch.name !== undefined) set.name = patch.name.trim() || current.name;
  if (patch.baseUrl !== undefined) set.baseUrl = patch.baseUrl.trim();
  if (patch.startCommand !== undefined)
    set.startCommand = patch.startCommand.trim() || null;
  if (patch.testDir !== undefined) set.testDir = patch.testDir.trim() || "tests";
  if (patch.envVars !== undefined) {
    const v = patch.envVars.trim();
    set.encryptedEnv = v ? encryptSecret(v) : null;
  }

  const [row] = await db
    .update(projects)
    .set(set)
    .where(and(eq(projects.id, id), eq(projects.userId, userId)))
    .returning();
  return row ?? null;
}

/** Decrypt a project's stored .env contents (null if none). */
export function getDecryptedEnv(project: Project): string | null {
  if (!project.encryptedEnv) return null;
  try {
    return decryptSecret(project.encryptedEnv);
  } catch {
    return null;
  }
}

/** Whether the project has stored env vars (without exposing them). */
export function hasEnv(project: Project): boolean {
  return Boolean(project.encryptedEnv);
}

/** Project + its linked repo (if any). */
export async function getProjectWithRepo(userId: string, id: string) {
  const project = await getProject(userId, id);
  if (!project) return null;
  let repo: typeof githubConnections.$inferSelect | null = null;
  if (project.repoConnectionId) {
    const rows = await db
      .select()
      .from(githubConnections)
      .where(eq(githubConnections.id, project.repoConnectionId))
      .limit(1);
    repo = rows[0] ?? null;
  }
  return { project, repo };
}
