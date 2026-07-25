import { NextResponse } from "next/server";
import { deleteSpec, readSpec } from "@/lib/projects";
import { getProject } from "@/lib/projects-db";
import { getSessionUser } from "@/lib/session-user";
import {
  deleteSandboxSpec,
  getSandboxState,
  readSandboxSpec,
} from "@/lib/sandbox/orchestrator";

export const runtime = "nodejs";

async function ctx(id: string) {
  const user = await getSessionUser();
  if (!user) return { error: "Unauthorized" as const, status: 401 };
  const project = await getProject(user.id, id);
  if (!project) return { error: "Project not found." as const, status: 404 };
  // Decide sandbox vs filesystem source.
  const state = project.repoConnectionId
    ? await getSandboxState(user.id, id)
    : null;
  const sandbox = Boolean(state && state.status === "ready");
  return { user, project, sandbox };
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const c = await ctx(id);
  if ("error" in c) return NextResponse.json({ error: c.error }, { status: c.status });

  const file = new URL(request.url).searchParams.get("file");
  if (!file || file.includes("..")) {
    return NextResponse.json({ error: "Invalid file." }, { status: 400 });
  }

  const content = c.sandbox ? await readSandboxSpec(id, file) : await readSpec(id, file);
  if (!content) {
    return NextResponse.json({ error: "Spec not found." }, { status: 404 });
  }
  return NextResponse.json({ file, content });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const c = await ctx(id);
  if ("error" in c) return NextResponse.json({ error: c.error }, { status: c.status });

  const file = new URL(request.url).searchParams.get("file");
  if (!file || file.includes("..")) {
    return NextResponse.json({ error: "Invalid file." }, { status: 400 });
  }

  const removed = c.sandbox
    ? await deleteSandboxSpec(id, file)
    : await deleteSpec(id, file);
  if (!removed) {
    return NextResponse.json(
      { error: "Spec not found or could not be deleted." },
      { status: 404 }
    );
  }
  return NextResponse.json({ ok: true, file });
}
