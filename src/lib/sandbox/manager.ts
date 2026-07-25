import Docker from "dockerode";
import { PassThrough } from "node:stream";

/**
 * Ephemeral Docker sandbox (see plan.md M10 + persistence model).
 *
 * Each authoring session gets an isolated container that clones the user's repo,
 * installs deps, and runs the dev server. The dev server is published to a host
 * port so the app can drive/preview it. Arbitrary repo code runs ONLY here —
 * never on the host. Containers are torn down when idle.
 *
 * This is the sandbox *core* (lifecycle + exec + clone + install + dev server).
 * Git commit/push, in-container Playwright, and idle-teardown + S3 WIP snapshot
 * build on top of this.
 */

const IMAGE = process.env.E2E_SANDBOX_IMAGE || "e2e-sandbox:latest";
const APP_PORT = "3100"; // in-container dev-server port convention
const WORKDIR = "/workspace";
const REPO_DIR = "/workspace/repo";

const g = globalThis as unknown as { __e2eDocker?: Docker };
function docker(): Docker {
  return (g.__e2eDocker ??= new Docker());
}

function containerName(id: string): string {
  return `e2e-sbx-${id}`;
}

/**
 * Host used to reach a sandbox's PUBLISHED port from wherever this app runs.
 * - Host/dev: "127.0.0.1" (the published port is on the same host).
 * - App-in-Docker: set SANDBOX_PUBLIC_HOST=host.docker.internal so the app
 *   container can reach ports published on the host by sibling sandboxes.
 */
export function sandboxPublicHost(): string {
  return process.env.SANDBOX_PUBLIC_HOST || "127.0.0.1";
}

export type ExecResult = { exitCode: number; stdout: string; stderr: string };
export type PackageManager = "bun" | "pnpm" | "yarn" | "npm";

// ── Lifecycle ────────────────────────────────────────────────────────────────

export async function createSandbox(
  id: string,
  opts: { cacheVolume?: string; memoryMb?: number; cpus?: number } = {}
): Promise<{ containerId: string }> {
  const d = docker();
  const name = containerName(id);

  // Remove any stale container with the same name.
  await removeIfExists(name);

  const binds: string[] = [];
  if (opts.cacheVolume) binds.push(`${opts.cacheVolume}:/cache`);

  const container = await d.createContainer({
    Image: IMAGE,
    name,
    Cmd: ["sleep", "infinity"],
    Tty: false,
    WorkingDir: WORKDIR,
    Env: [
      `PORT=${APP_PORT}`,
      "HOST=0.0.0.0",
      "CI=1",
      // Let corepack fetch the repo's pinned pnpm/yarn without an interactive prompt.
      "COREPACK_ENABLE_DOWNLOAD_PROMPT=0",
      "COREPACK_ENABLE_STRICT=0",
      // Persist package-manager caches on the mounted volume for fast re-boots.
      "BUN_INSTALL_CACHE_DIR=/cache/bun",
      "npm_config_cache=/cache/npm",
      "YARN_CACHE_FOLDER=/cache/yarn",
    ],
    ExposedPorts: { [`${APP_PORT}/tcp`]: {} },
    Labels: { "e2e.sandbox": "true", "e2e.id": id },
    HostConfig: {
      Memory: (opts.memoryMb ?? 2048) * 1024 * 1024,
      NanoCpus: (opts.cpus ?? 2) * 1_000_000_000,
      PortBindings: { [`${APP_PORT}/tcp`]: [{ HostPort: "" }] },
      Binds: binds.length ? binds : undefined,
      // Prevent runaway pid usage from arbitrary repo code.
      PidsLimit: 512,
    },
  });

  await container.start();
  return { containerId: container.id };
}

async function removeIfExists(name: string): Promise<void> {
  try {
    const c = docker().getContainer(name);
    await c.remove({ force: true });
  } catch {
    /* not present */
  }
}

export async function stopSandbox(id: string): Promise<void> {
  await removeIfExists(containerName(id));
}

/** Host port the container's dev server is published on, or null. */
export async function getHostPort(id: string): Promise<string | null> {
  try {
    const info = await docker().getContainer(containerName(id)).inspect();
    const binding = info.NetworkSettings?.Ports?.[`${APP_PORT}/tcp`];
    return binding?.[0]?.HostPort ?? null;
  } catch {
    return null;
  }
}

// ── Exec ─────────────────────────────────────────────────────────────────────

/** Run a command (bash -lc) and buffer its output. */
export async function exec(
  id: string,
  command: string,
  opts: { cwd?: string } = {}
): Promise<ExecResult> {
  const container = docker().getContainer(containerName(id));
  const cwd = opts.cwd ?? WORKDIR;
  const e = await container.exec({
    Cmd: ["bash", "-lc", command],
    AttachStdout: true,
    AttachStderr: true,
    WorkingDir: cwd,
  });
  const stream = await e.start({ Tty: false });

  const stdout = new PassThrough();
  const stderr = new PassThrough();
  let out = "";
  let err = "";
  stdout.on("data", (c) => (out += c.toString()));
  stderr.on("data", (c) => (err += c.toString()));
  container.modem.demuxStream(stream, stdout, stderr);

  await new Promise<void>((resolve, reject) => {
    stream.on("end", () => resolve());
    stream.on("error", reject);
  });
  const info = await e.inspect();
  return { exitCode: info.ExitCode ?? 0, stdout: out, stderr: err };
}

/** Start a long-running process in the background; returns its pid. */
export async function execDetached(
  id: string,
  command: string,
  logFile = "dev.log",
  cwd = REPO_DIR
): Promise<{ pid: string }> {
  const res = await exec(
    id,
    `cd ${cwd} && nohup bash -lc ${shellQuote(command)} > ${WORKDIR}/${logFile} 2>&1 & echo $!`
  );
  return { pid: res.stdout.trim() };
}

export async function readLog(id: string, logFile = "dev.log"): Promise<string> {
  const res = await exec(id, `cat ${WORKDIR}/${logFile} 2>/dev/null || true`);
  return res.stdout;
}

// ── Repo + deps + dev server ─────────────────────────────────────────────────

export async function cloneRepo(
  id: string,
  repoUrl: string,
  branch: string,
  baseBranch?: string
): Promise<ExecResult> {
  // Shallow clone, then create the working branch off the base.
  const base = baseBranch ? `--branch ${shellQuote(baseBranch)} ` : "";
  return exec(
    id,
    `rm -rf ${REPO_DIR} && git clone --depth 1 ${base}${shellQuote(repoUrl)} ${REPO_DIR} ` +
      `&& cd ${REPO_DIR} && git checkout -b ${shellQuote(branch)}`
  );
}

export async function detectPackageManager(id: string): Promise<PackageManager> {
  const res = await exec(id, `ls ${REPO_DIR}`);
  const files = res.stdout;
  if (files.includes("bun.lockb") || files.includes("bun.lock")) return "bun";
  if (files.includes("pnpm-lock.yaml")) return "pnpm";
  if (files.includes("yarn.lock")) return "yarn";
  return "npm";
}

export async function installDeps(
  id: string,
  pm: PackageManager
): Promise<ExecResult> {
  const cmd =
    pm === "bun"
      ? "bun install"
      : pm === "pnpm"
        ? "pnpm install --prefer-offline"
        : pm === "yarn"
          ? "yarn install"
          : "npm install --prefer-offline --no-audit --no-fund";
  return exec(id, cmd, { cwd: REPO_DIR });
}

export function defaultStartCommand(pm: PackageManager): string {
  // Run the app's own dev script — we bridge whatever port it picks to 3100.
  return `${pm} run dev`;
}

/**
 * Install deps and start the dev server in the BACKGROUND, streaming all output
 * to /workspace/boot.log so the UI can tail it live. Returns immediately.
 *
 * The app is free to bind whatever port it wants (e.g. Vite's 5173) — we detect
 * that port from the log and bridge the published port (3100) to it via socat.
 * This is framework-agnostic (no fragile --port flags).
 */
export async function bootDetached(
  id: string,
  pm: PackageManager,
  startCommand?: string
): Promise<{ pid: string }> {
  const install =
    pm === "bun"
      ? "bun install"
      : pm === "pnpm"
        ? "pnpm install"
        : pm === "yarn"
          ? "yarn install"
          : "npm install --no-audit --no-fund";
  const start = startCommand || defaultStartCommand(pm);
  const script = [
    `echo "=== installing dependencies (${pm}) ==="`,
    `( while true; do sleep 15; echo "… still installing ($(date -u +%H:%M:%S)) — large installs can take a few minutes"; done ) &`,
    `HB=$!`,
    `timeout 600 ${install}; CODE=$?`,
    `kill $HB 2>/dev/null`,
    `if [ $CODE -ne 0 ]; then echo "!!! dependency install failed or timed out (exit $CODE)."; exit $CODE; fi`,
    `echo "=== starting dev server ==="`,
    `${start} &`,
    `DEV=$!`,
    `echo "=== detecting app port ==="`,
    `APPPORT=""`,
    `for i in $(seq 1 120); do APPPORT=$(ss -ltnH 2>/dev/null | tr -s " " | cut -d" " -f4 | sed "s/.*://" | sort -un | grep -v "^${APP_PORT}$" | head -1); if [ -n "$APPPORT" ]; then break; fi; sleep 1; done`,
    `if [ -z "$APPPORT" ]; then APPPORT=5173; echo "(could not detect a listening port; assuming 5173)"; fi`,
    `echo "detected app listening on port $APPPORT"`,
    `echo "=== bridging published :${APP_PORT} -> app :$APPPORT ==="`,
    `socat TCP-LISTEN:${APP_PORT},fork,reuseaddr TCP:127.0.0.1:$APPPORT`,
    `wait $DEV`,
  ].join("\n");
  return execDetached(id, script, "boot.log");
}

/**
 * Start the dev server (detached) and wait until the published host port
 * responds. `command` is the framework start command (e.g. "npm run dev").
 * The server must bind 0.0.0.0:$PORT (3100) — we pass PORT + common flags.
 */
export async function startDevServer(
  id: string,
  command: string,
  opts: { readinessTimeoutMs?: number } = {}
): Promise<{ hostPort: string; ready: boolean; log: string }> {
  await execDetached(id, `PORT=${APP_PORT} ${command}`, "dev.log");

  const hostPort = (await getHostPort(id)) ?? "";
  const ready = hostPort
    ? await waitForHttp(`http://${sandboxPublicHost()}:${hostPort}`, opts.readinessTimeoutMs ?? 60_000)
    : false;
  return { hostPort, ready, log: await readLog(id) };
}

async function waitForHttp(url: string, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
      // Any HTTP response means the server is up (even 404).
      if (res.status > 0) return true;
    } catch {
      /* not up yet */
    }
    await sleep(1000);
  }
  return false;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function shellQuote(s: string): string {
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

// ── Git operations (branch / write / commit / push) ──────────────────────────

/** Authenticated clone URL. With a token, private repos clone + push. */
export function repoAuthUrl(fullName: string, token?: string): string {
  return token
    ? `https://x-access-token:${token}@github.com/${fullName}.git`
    : `https://github.com/${fullName}.git`;
}

export async function configureGit(
  id: string,
  name = "e2e bot",
  email = "bot@e2e.local"
): Promise<void> {
  await exec(
    id,
    `git config --global user.name ${shellQuote(name)} && ` +
      `git config --global user.email ${shellQuote(email)} && ` +
      `git config --global init.defaultBranch main`
  );
}

export async function currentBranch(id: string): Promise<string> {
  return (
    await exec(id, `git -C ${REPO_DIR} rev-parse --abbrev-ref HEAD`)
  ).stdout.trim();
}

export async function listBranches(id: string): Promise<string[]> {
  const r = await exec(
    id,
    `git -C ${REPO_DIR} branch --format='%(refname:short)'`
  );
  return r.stdout
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
}

export async function createBranch(id: string, name: string): Promise<ExecResult> {
  return exec(id, `git -C ${REPO_DIR} checkout -b ${shellQuote(name)}`);
}

export async function checkoutBranch(id: string, name: string): Promise<ExecResult> {
  return exec(id, `git -C ${REPO_DIR} checkout ${shellQuote(name)}`);
}

/** Write/overwrite a file inside the repo working tree (base64-safe). */
export async function writeFileInRepo(
  id: string,
  relPath: string,
  content: string
): Promise<ExecResult> {
  const b64 = Buffer.from(content, "utf8").toString("base64");
  const target = `${REPO_DIR}/${relPath}`;
  return exec(
    id,
    `mkdir -p "$(dirname ${shellQuote(target)})" && ` +
      `printf %s ${shellQuote(b64)} | base64 -d > ${shellQuote(target)}`
  );
}

export async function readFileInRepo(
  id: string,
  relPath: string
): Promise<string> {
  return (await exec(id, `cat ${shellQuote(`${REPO_DIR}/${relPath}`)} 2>/dev/null || true`))
    .stdout;
}

/** List *.spec.ts files under a dir in the repo (paths relative to repo root). */
export async function listRepoSpecs(
  id: string,
  testDir: string
): Promise<string[]> {
  const r = await exec(
    id,
    `cd ${REPO_DIR} && find ${shellQuote(testDir)} -type f -name '*.spec.ts' 2>/dev/null | sort`
  );
  return r.stdout
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Delete a file from the repo working tree. Returns true if it existed. */
export async function deleteFileInRepo(
  id: string,
  relPath: string
): Promise<boolean> {
  const target = `${REPO_DIR}/${relPath}`;
  const r = await exec(
    id,
    `if [ -f ${shellQuote(target)} ]; then rm -f ${shellQuote(target)} && echo removed; fi`
  );
  return r.stdout.includes("removed");
}

/** Porcelain status lines (empty = clean working tree). */
export async function gitStatus(id: string): Promise<string[]> {
  const r = await exec(id, `git -C ${REPO_DIR} status --porcelain`);
  return r.stdout
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
}

export async function gitDiff(id: string): Promise<string> {
  return (await exec(id, `git -C ${REPO_DIR} add -A -N && git -C ${REPO_DIR} diff HEAD`))
    .stdout;
}

export async function gitLog(id: string, n = 5): Promise<string> {
  return (await exec(id, `git -C ${REPO_DIR} log --oneline -n ${n} 2>/dev/null || true`))
    .stdout;
}

export async function commitAll(
  id: string,
  message: string
): Promise<ExecResult> {
  return exec(
    id,
    `git -C ${REPO_DIR} add -A && git -C ${REPO_DIR} commit -m ${shellQuote(message)}`
  );
}

/** Push the branch to origin (origin carries the token from the clone URL). */
export async function push(id: string, branch: string): Promise<ExecResult> {
  return exec(id, `git -C ${REPO_DIR} push -u origin ${shellQuote(branch)}`);
}

/** Count of local commits not yet on any origin remote (i.e. pushable). */
export async function gitAhead(id: string): Promise<number> {
  const r = await exec(
    id,
    `git -C ${REPO_DIR} rev-list --count HEAD --not --remotes=origin 2>/dev/null || echo 0`
  );
  const n = parseInt(r.stdout.trim() || "0", 10);
  return Number.isFinite(n) ? n : 0;
}
