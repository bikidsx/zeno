import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { sandboxes } from "@/db/schema";
import * as sbx from "@/lib/sandbox/manager";

/**
 * Orchestrates one ephemeral sandbox per project: clone the connected repo on a
 * working branch, (optionally) install + start the dev server, and expose git
 * operations (write specs, commit, push, branch). State is tracked in the
 * `sandboxes` table so respin/teardown can reason about it.
 */

const DEFAULT_BRANCH = "e2e/tests";

export type SandboxState = typeof sandboxes.$inferSelect;

function key(projectId: string): string {
  return `proj-${projectId}`;
}

async function upsertState(
  userId: string,
  projectId: string,
  patch: Partial<Omit<SandboxState, "id" | "userId" | "projectId">>
): Promise<SandboxState> {
  const existing = (
    await db
      .select()
      .from(sandboxes)
      .where(
        and(eq(sandboxes.userId, userId), eq(sandboxes.projectId, projectId))
      )
      .limit(1)
  )[0];

  if (existing) {
    const [row] = await db
      .update(sandboxes)
      .set({ ...patch, lastActiveAt: new Date() })
      .where(eq(sandboxes.id, existing.id))
      .returning();
    return row;
  }
  const [row] = await db
    .insert(sandboxes)
    .values({ userId, projectId, status: "pending", ...patch })
    .returning();
  return row;
}

export async function getSandboxState(
  userId: string,
  projectId: string
): Promise<SandboxState | null> {
  const rows = await db
    .select()
    .from(sandboxes)
    .where(and(eq(sandboxes.userId, userId), eq(sandboxes.projectId, projectId)))
    .limit(1);
  return rows[0] ?? null;
}

/**
 * Start (or restart) a sandbox for a project: create container, clone the repo
 * on a working branch, optionally install deps + start the dev server.
 */
export async function startSandboxForProject(opts: {
  userId: string;
  projectId: string;
  repoFullName: string;
  token?: string;
  branch?: string;
  baseBranch?: string;
  boot?: boolean; // install + start dev server (slow)
  startCommand?: string;
  env?: string; // .env contents to write into the repo before boot
}): Promise<SandboxState> {
  const {
    userId,
    projectId,
    repoFullName,
    token,
    baseBranch,
    boot = false,
    env,
  } = opts;
  const branch = opts.branch || DEFAULT_BRANCH;
  const id = key(projectId);

  await upsertState(userId, projectId, { status: "starting", branch });

  try {
    await sbx.stopSandbox(id); // clear any stale container
    await sbx.createSandbox(id, {
      memoryMb: 2048,
      cpus: 2,
      cacheVolume: `e2e-cache-${projectId}`,
    });
    await sbx.configureGit(id);

    const url = sbx.repoAuthUrl(repoFullName, token);
    const clone = await sbx.cloneRepo(id, url, branch, baseBranch);
    if (clone.exitCode !== 0) {
      throw new Error(`Clone failed: ${clone.stderr.slice(0, 300)}`);
    }

    // Inject the project's .env so the dev server (e.g. Vite VITE_*) can boot.
    if (env && env.trim()) {
      await sbx.writeFileInRepo(id, ".env", env);
    }

    if (boot) {
      // Kick off install + dev server in the BACKGROUND (logs → boot.log).
      // Readiness is detected later via probeReadiness (the UI tails logs).
      const pm = await sbx.detectPackageManager(id);
      await sbx.bootDetached(id, pm, opts.startCommand);
      return upsertState(userId, projectId, {
        status: "starting",
        containerId: id,
        branch,
        appUrl: null,
      });
    }

    return upsertState(userId, projectId, {
      status: "ready",
      containerId: id,
      branch,
      appUrl: null,
    });
  } catch (e) {
    await upsertState(userId, projectId, { status: "error" });
    throw e;
  }
}

/**
 * If a sandbox is "starting", check whether its dev server is now responding on
 * the published host port; if so, flip it to "ready" and record the app URL.
 * The UI calls this while tailing boot logs.
 */
export async function probeReadiness(
  userId: string,
  projectId: string
): Promise<SandboxState | null> {
  const state = await getSandboxState(userId, projectId);
  if (!state || state.status !== "starting") return state;

  const port = await sbx.getHostPort(key(projectId));
  if (!port) return state;

  const host = sbx.sandboxPublicHost();
  const ok = await fetch(`http://${host}:${port}`, {
    signal: AbortSignal.timeout(2500),
  })
    .then((r) => r.status > 0)
    .catch(() => false);

  if (ok) {
    return upsertState(userId, projectId, {
      status: "ready",
      appUrl: `http://${host}:${port}`,
    });
  }
  return state;
}

export async function stopSandboxForProject(
  userId: string,
  projectId: string
): Promise<void> {
  await sbx.stopSandbox(key(projectId));
  await upsertState(userId, projectId, { status: "stopped", appUrl: null });
}

// ── Git-centric operations (require a ready sandbox) ─────────────────────────

export async function writeSpecToSandbox(
  projectId: string,
  relPath: string,
  content: string
) {
  return sbx.writeFileInRepo(key(projectId), relPath, content);
}

/** List spec files in the sandbox repo (paths relative to repo root). */
export async function listSandboxSpecs(projectId: string, testDir: string) {
  return sbx.listRepoSpecs(key(projectId), testDir);
}

/** Read a spec file from the sandbox repo (path relative to repo root). */
export async function readSandboxSpec(projectId: string, relPath: string) {
  return sbx.readFileInRepo(key(projectId), relPath);
}

/** Delete a spec file from the sandbox repo working tree. */
export async function deleteSandboxSpec(projectId: string, relPath: string) {
  return sbx.deleteFileInRepo(key(projectId), relPath);
}

export async function commitChanges(projectId: string, message: string) {
  return sbx.commitAll(key(projectId), message);
}

export async function pushChanges(projectId: string, branch: string) {
  return sbx.push(key(projectId), branch);
}

export async function statusChanges(projectId: string) {
  return sbx.gitStatus(key(projectId));
}

export async function aheadCount(projectId: string) {
  return sbx.gitAhead(key(projectId));
}

export async function currentBranchFor(projectId: string) {
  return sbx.currentBranch(key(projectId));
}

/** Read the dev-server log from the sandbox (to debug boot failures). */
export async function getDevLog(projectId: string): Promise<string> {
  return sbx.readLog(key(projectId), "boot.log");
}

export async function diffChanges(projectId: string) {
  return sbx.gitDiff(key(projectId));
}

export async function listProjectBranches(projectId: string) {
  return sbx.listBranches(key(projectId));
}

export async function createProjectBranch(projectId: string, name: string) {
  return sbx.createBranch(key(projectId), name);
}

export async function checkoutProjectBranch(projectId: string, name: string) {
  return sbx.checkoutBranch(key(projectId), name);
}
