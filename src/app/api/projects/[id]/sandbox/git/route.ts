import { NextResponse } from "next/server";
import { getProject } from "@/lib/projects-db";
import { getSessionUser } from "@/lib/session-user";
import {
  aheadCount,
  currentBranchFor,
  probeReadiness,
  statusChanges,
} from "@/lib/sandbox/orchestrator";

export const runtime = "nodejs";

export async function GET(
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

  const state = await probeReadiness(user.id, id);
  if (!state || state.status !== "ready") {
    return NextResponse.json({ ready: false, status: state?.status ?? "none" });
  }

  const [branch, changed, ahead] = await Promise.all([
    currentBranchFor(id),
    statusChanges(id),
    aheadCount(id),
  ]);

  return NextResponse.json({
    ready: true,
    branch,
    appUrl: state.appUrl,
    changed,
    changedCount: changed.length,
    ahead,
  });
}
