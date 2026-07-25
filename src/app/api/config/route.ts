import { NextResponse } from "next/server";
import { PROVIDER_CATALOG } from "@/lib/ai/registry";
import {
  getClientConfig,
  saveConfig,
  saveConfigInputSchema,
} from "@/lib/config";
import { getSessionUser } from "@/lib/session-user";

// Reads/writes the DB → Node.js runtime.
export const runtime = "nodejs";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const config = await getClientConfig(user.id);
  return NextResponse.json({ catalog: PROVIDER_CATALOG, ...config });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = saveConfigInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid config.", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  await saveConfig(user.id, parsed.data);
  const config = await getClientConfig(user.id);
  return NextResponse.json({ ok: true, catalog: PROVIDER_CATALOG, ...config });
}
