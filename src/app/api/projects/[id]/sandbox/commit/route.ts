import { NextResponse } from "next/server";
import { z } from "zod";
import { getProjectWithRepo } from "@/lib/projects-db";
import { getSessionUser } from "@/lib/session-user";
import {
  commitChanges,
  diffChanges,
  getSandboxState,
  pushChanges,
  statusChanges,
} from "@/lib/sandbox/orchestrator";

export const runtime = "nodejs";
export const maxDuration = 120;

const schema = z.object({
  message: z.string().min(1).max(300),
  push: z.boolean().optional(),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const owned = await getProjectWithRepo(user.id, id);
  if (!owned) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  const state = await getSandboxState(user.id, id);
  if (!state || state.status !== "ready") {
    return NextResponse.json(
      { error: "Sandbox is not running. Start it first." },
      { status: 400 }
    );
  }

  const parsed = schema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "A commit message is required." }, { status: 400 });
  }

  const changed = await statusChanges(id);
  if (changed.length === 0) {
    return NextResponse.json({ ok: true, committed: false, message: "Nothing to commit." });
  }

  const diffPreview = (await diffChanges(id)).slice(0, 2000);
  const commit = await commitChanges(id, parsed.data.message);
  if (commit.exitCode !== 0) {
    return NextResponse.json(
      { error: `Commit failed: ${commit.stderr.slice(0, 300)}` },
      { status: 500 }
    );
  }

  let pushed = false;
  let pushError: string | undefined;
  if (parsed.data.push) {
    const branch = state.branch || "e2e/tests";
    const res = await pushChanges(id, branch);
    pushed = res.exitCode === 0;
    if (!pushed) pushError = res.stderr.slice(0, 300);
  }

  return NextResponse.json({
    ok: true,
    committed: true,
    pushed,
    pushError,
    changedFiles: changed,
    diffPreview,
  });
}
