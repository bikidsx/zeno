import { NextResponse } from "next/server";
import { getProjectWithRepo, getDecryptedEnv } from "@/lib/projects-db";
import { getSessionUser } from "@/lib/session-user";
import { getGitHubAccessToken } from "@/lib/github";
import {
  getSandboxState,
  startSandboxForProject,
} from "@/lib/sandbox/orchestrator";

// Drives Docker + git → Node.js runtime, long-lived (install/dev can be slow).
export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const state = await getSandboxState(user.id, id);
  return NextResponse.json({ sandbox: state });
}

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
  if (!owned.repo) {
    return NextResponse.json(
      { error: "Connect a GitHub repo to this project first." },
      { status: 400 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    boot?: boolean;
    branch?: string;
    startCommand?: string;
  };

  const token = (await getGitHubAccessToken()) ?? undefined;

  try {
    const state = await startSandboxForProject({
      userId: user.id,
      projectId: id,
      repoFullName: owned.repo.repoFullName,
      token,
      baseBranch: owned.repo.defaultBranch,
      branch: body.branch,
      boot: body.boot ?? false,
      startCommand: body.startCommand ?? owned.project.startCommand ?? undefined,
      env: getDecryptedEnv(owned.project) ?? undefined,
    });
    return NextResponse.json({ sandbox: state });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Failed to start sandbox." },
      { status: 500 }
    );
  }
}
