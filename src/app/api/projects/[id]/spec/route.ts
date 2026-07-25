import { NextResponse } from "next/server";
import { deleteSpec, readSpec } from "@/lib/projects";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const file = new URL(request.url).searchParams.get("file");
  if (!file) {
    return NextResponse.json({ error: "file is required." }, { status: 400 });
  }
  const content = await readSpec(id, file);
  if (content === null) {
    return NextResponse.json({ error: "Spec not found." }, { status: 404 });
  }
  return NextResponse.json({ file, content });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const file = new URL(request.url).searchParams.get("file");
  if (!file) {
    return NextResponse.json({ error: "file is required." }, { status: 400 });
  }
  const removed = await deleteSpec(id, file);
  if (!removed) {
    return NextResponse.json(
      { error: "Spec not found or could not be deleted." },
      { status: 404 }
    );
  }
  return NextResponse.json({ ok: true, file });
}
