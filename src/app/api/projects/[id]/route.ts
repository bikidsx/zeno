import { NextResponse } from "next/server";
import { z } from "zod";
import {
  deleteProject,
  getProject,
  hasEnv,
  updateProjectSettings,
} from "@/lib/projects-db";
import {
  deleteProjectFiles,
  ensureProjectScaffold,
  listSpecs,
} from "@/lib/projects";
import { getSessionUser } from "@/lib/session-user";
import { getSandboxState, listSandboxSpecs } from "@/lib/sandbox/orchestrator";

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
  await ensureProjectScaffold(project.id, project.name, project.baseUrl);

  // Repo-connected + running sandbox → list specs from the cloned repo.
  // Otherwise → the local filesystem scaffold.
  let specs: { name: string; size: number }[] = [];
  let source: "sandbox" | "fs" = "fs";
  const state = project.repoConnectionId
    ? await getSandboxState(user.id, id)
    : null;
  if (state && state.status === "ready") {
    const files = await listSandboxSpecs(id, project.testDir || "tests");
    specs = files.map((name) => ({ name, size: 0 }));
    source = "sandbox";
  } else {
    specs = (await listSpecs(id)).map((s) => ({ name: s.name, size: s.size }));
  }

  return NextResponse.json({
    project: {
      id: project.id,
      name: project.name,
      baseUrl: project.baseUrl,
      repoConnectionId: project.repoConnectionId,
      startCommand: project.startCommand,
      testDir: project.testDir,
      hasEnv: hasEnv(project),
    },
    source,
    specs,
  });
}

const patchSchema = z.object({
  name: z.string().max(80).optional(),
  baseUrl: z.string().max(500).optional(),
  envVars: z.string().max(20000).optional(),
  startCommand: z.string().max(300).optional(),
  testDir: z.string().max(200).optional(),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const parsed = patchSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid settings." }, { status: 400 });
  }

  const project = await updateProjectSettings(user.id, id, parsed.data);
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }
  await ensureProjectScaffold(project.id, project.name, project.baseUrl);
  return NextResponse.json({
    ok: true,
    project: {
      id: project.id,
      name: project.name,
      baseUrl: project.baseUrl,
      startCommand: project.startCommand,
      testDir: project.testDir,
      hasEnv: hasEnv(project),
    },
  });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const removed = await deleteProject(user.id, id);
  if (!removed) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }
  // Best-effort cleanup of the on-disk Playwright scaffold; the DB row is the
  // source of truth, so failures here don't fail the request.
  await deleteProjectFiles(id).catch(() => {});
  return NextResponse.json({ ok: true });
}
