import { spawn } from "node:child_process";
import path from "node:path";
import { NextResponse } from "next/server";
import { getProject } from "@/lib/projects-db";
import { ensureProjectScaffold, projectDir, workspaceDir } from "@/lib/projects";
import { getSessionUser } from "@/lib/session-user";

// Spawns the Playwright test runner (arbitrary TS execution) → Node.js runtime.
export const runtime = "nodejs";
export const maxDuration = 300;

type TestResult = {
  title: string;
  status: "passed" | "failed" | "timedout" | "skipped" | "interrupted";
  durationMs: number;
  error?: string;
};

type RunSummary = {
  ok: boolean;
  stats: { expected: number; unexpected: number; flaky: number; skipped: number };
  durationMs: number;
  tests: TestResult[];
};

/* eslint-disable @typescript-eslint/no-explicit-any */
function parseReport(json: any): RunSummary {
  const tests: TestResult[] = [];

  const walkSuite = (suite: any, prefix: string) => {
    const title = [prefix, suite.title].filter(Boolean).join(" › ");
    for (const spec of suite.specs ?? []) {
      const specTitle = [title, spec.title].filter(Boolean).join(" › ");
      const result = spec.tests?.[0]?.results?.[0];
      const status = (result?.status ?? (spec.ok ? "passed" : "failed")) as TestResult["status"];
      const errorMsg = result?.errors?.[0]?.message ?? result?.error?.message;
      tests.push({
        title: specTitle,
        status,
        durationMs: result?.duration ?? 0,
        error: errorMsg ? stripAnsi(String(errorMsg)).slice(0, 600) : undefined,
      });
    }
    for (const child of suite.suites ?? []) walkSuite(child, title);
  };

  for (const suite of json.suites ?? []) walkSuite(suite, "");

  const stats = json.stats ?? {};
  return {
    ok: (stats.unexpected ?? 0) === 0,
    stats: {
      expected: stats.expected ?? 0,
      unexpected: stats.unexpected ?? 0,
      flaky: stats.flaky ?? 0,
      skipped: stats.skipped ?? 0,
    },
    durationMs: stats.duration ?? 0,
    tests,
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

function stripAnsi(s: string): string {
  // eslint-disable-next-line no-control-regex
  return s.replace(/\u001b\[[0-9;]*m/g, "");
}

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const project = await getProject(user.id, id);
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }
  await ensureProjectScaffold(project.id, project.name, project.baseUrl);

  const bin = path.join(
    workspaceDir(),
    "node_modules",
    ".bin",
    process.platform === "win32" ? "playwright.cmd" : "playwright"
  );

  return await new Promise<Response>((resolve) => {
    const child = spawn(bin, ["test", "--reporter=json"], {
      cwd: projectDir(id),
      env: { ...process.env },
    });

    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d.toString()));
    child.stderr.on("data", (d) => (stderr += d.toString()));

    const timer = setTimeout(() => child.kill("SIGKILL"), 240_000);

    child.on("error", (err) => {
      clearTimeout(timer);
      resolve(
        NextResponse.json(
          { error: `Failed to start Playwright: ${err.message}` },
          { status: 500 }
        )
      );
    });

    child.on("close", () => {
      clearTimeout(timer);
      // Playwright prints the JSON report to stdout with --reporter=json.
      const start = stdout.indexOf("{");
      const jsonText = start >= 0 ? stdout.slice(start) : "";
      try {
        const report = JSON.parse(jsonText);
        resolve(NextResponse.json(parseReport(report)));
      } catch {
        resolve(
          NextResponse.json(
            {
              error:
                "Could not parse test output. Is there at least one spec?",
              detail: stripAnsi((stderr || stdout).slice(-800)),
            },
            { status: 200 }
          )
        );
      }
    });
  });
}
