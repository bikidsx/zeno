import { NextResponse } from "next/server";
import { getProject, listSpecs } from "@/lib/projects";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const project = await getProject(id);
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }
  const specs = await listSpecs(id);
  return NextResponse.json({
    project,
    specs: specs.map((s) => ({ name: s.name, size: s.size })),
  });
}
