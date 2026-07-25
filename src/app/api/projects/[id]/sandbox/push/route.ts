import { NextResponse } from "next/server";
import { getProject } from "@/lib/projects-db";
import { getSessionUser } from "@/lib/session-user";
import { getSandboxState, pushChanges } from "@/lib/sandbox/orchestrator";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const project = await getProject(user.id, id);
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }
  const state = await getSandboxState(user.id, id);
  if (!state || state.status !== "ready") {
    return NextResponse.json({ error: "Sandbox is not running." }, { status: 400 });
  }

  const res = await pushChanges(id, state.branch || "e2e/tests");
  if (res.exitCode !== 0) {
    return NextResponse.json(
      { error: res.stderr.slice(0, 400) || "Push failed. Is GitHub connected with push access?" },
      { status: 400 }
    );
  }
  return NextResponse.json({ ok: true, branch: state.branch });
}
