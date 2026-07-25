import { NextResponse } from "next/server";
import { z } from "zod";
import { getProject } from "@/lib/projects-db";
import { getSessionUser } from "@/lib/session-user";
import {
  checkoutProjectBranch,
  createProjectBranch,
  getSandboxState,
  listProjectBranches,
} from "@/lib/sandbox/orchestrator";

export const runtime = "nodejs";

async function requireReadySandbox(id: string) {
  const user = await getSessionUser();
  if (!user) return { error: "Unauthorized" as const, status: 401 };
  const project = await getProject(user.id, id);
  if (!project) return { error: "Project not found." as const, status: 404 };
  const state = await getSandboxState(user.id, id);
  if (!state || state.status !== "ready") {
    return { error: "Sandbox is not running. Start it first." as const, status: 400 };
  }
  return { user, project };
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const ctx = await requireReadySandbox(id);
  if ("error" in ctx) {
    return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  }
  return NextResponse.json({ branches: await listProjectBranches(id) });
}

const schema = z.object({
  name: z.string().min(1).max(120),
  create: z.boolean().optional(),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const ctx = await requireReadySandbox(id);
  if ("error" in ctx) {
    return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  }

  const parsed = schema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "A branch name is required." }, { status: 400 });
  }

  const res = parsed.data.create
    ? await createProjectBranch(id, parsed.data.name)
    : await checkoutProjectBranch(id, parsed.data.name);

  if (res.exitCode !== 0) {
    return NextResponse.json(
      { error: res.stderr.slice(0, 300) || "Branch operation failed." },
      { status: 400 }
    );
  }
  return NextResponse.json({
    ok: true,
    branch: parsed.data.name,
    branches: await listProjectBranches(id),
  });
}
