import { NextResponse } from "next/server";
import { PROVIDER_CATALOG } from "@/lib/ai/registry";
import {
  getClientConfig,
  saveConfig,
  saveConfigInputSchema,
} from "@/lib/config";

// Reads/writes local files → must run in the Node.js runtime.
export const runtime = "nodejs";

export async function GET() {
  const config = await getClientConfig();
  return NextResponse.json({ catalog: PROVIDER_CATALOG, ...config });
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body." },
      { status: 400 }
    );
  }

  const parsed = saveConfigInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid config.", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  await saveConfig(parsed.data);
  const config = await getClientConfig();
  return NextResponse.json({ ok: true, catalog: PROVIDER_CATALOG, ...config });
}
