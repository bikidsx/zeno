import { NextResponse } from "next/server";
import { generateText } from "ai";
import { z } from "zod";
import { isProviderId, resolveModel } from "@/lib/ai/registry";
import { db } from "@/db/client";
import { providerKeys } from "@/db/schema";
import { eq } from "drizzle-orm";
import { effectiveApiKey } from "@/lib/config";
import { getSessionUser } from "@/lib/session-user";

// Instantiates providers + performs a network call → Node.js runtime.
export const runtime = "nodejs";

const testInputSchema = z.object({
  provider: z.string().refine(isProviderId, "Unknown provider"),
  modelId: z.string().min(1),
  apiKey: z.string().optional(),
  baseURL: z.string().optional(),
});

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = testInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Invalid request.", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { provider, modelId } = parsed.data;
  if (!isProviderId(provider)) {
    return NextResponse.json({ ok: false, error: "Unknown provider." }, { status: 400 });
  }

  // Prefer a key supplied in the request; otherwise stored (this user) or env.
  const typedKey = parsed.data.apiKey?.trim();
  const rows = await db
    .select()
    .from(providerKeys)
    .where(eq(providerKeys.userId, user.id));
  const apiKey = typedKey || effectiveApiKey(provider, rows).key;
  if (!apiKey) {
    return NextResponse.json(
      { ok: false, error: "No API key provided or configured for this provider." },
      { status: 400 }
    );
  }

  const baseURL =
    parsed.data.baseURL?.trim() ||
    rows.find((r) => r.provider === provider)?.baseUrl?.trim();

  try {
    const model = resolveModel({
      provider,
      modelId,
      apiKey,
      ...(baseURL ? { baseURL } : {}),
    });
    const { text } = await generateText({
      model,
      prompt: "Reply with the single word: ok",
      abortSignal: AbortSignal.timeout(20_000),
    });
    return NextResponse.json({
      ok: true,
      provider,
      modelId,
      sample: text.trim().slice(0, 40),
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Connection test failed.";
    return NextResponse.json({ ok: false, error: message }, { status: 200 });
  }
}
