import { NextResponse } from "next/server";
import { z } from "zod";
import { actNavigate } from "@/lib/browser/session";

// Drives the live Playwright session → Node.js runtime.
export const runtime = "nodejs";

const schema = z.object({ url: z.string().min(1) });

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "url is required." }, { status: 400 });
  }

  const result = await actNavigate(id, parsed.data.url);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 200 });
  }
  return NextResponse.json({ ok: true, message: result.message });
}
