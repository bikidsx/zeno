import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import { githubConnections } from "@/db/schema";
import { getGitHubAccessToken, getRepo } from "@/lib/github";
import { getSessionUser } from "@/lib/session-user";

export const runtime = "nodejs";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const connections = await db
    .select()
    .from(githubConnections)
    .where(eq(githubConnections.userId, user.id))
    .orderBy(desc(githubConnections.createdAt));
  return NextResponse.json({ connections });
}

const connectSchema = z.object({
  repoFullName: z.string().regex(/^[^/\s]+\/[^/\s]+$/, "Expected owner/name"),
});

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
  const parsed = connectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input." },
      { status: 400 }
    );
  }

  const token = await getGitHubAccessToken();
  if (!token) {
    return NextResponse.json(
      { error: "GitHub is not connected. Sign in with GitHub first." },
      { status: 400 }
    );
  }

  // Validate the repo exists and capture its default branch.
  let defaultBranch = "main";
  try {
    const repo = await getRepo(token, parsed.data.repoFullName);
    defaultBranch = repo.defaultBranch;
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Repo not accessible." },
      { status: 400 }
    );
  }

  // Upsert the connection (unique per user + repo).
  const existing = await db
    .select()
    .from(githubConnections)
    .where(
      and(
        eq(githubConnections.userId, user.id),
        eq(githubConnections.repoFullName, parsed.data.repoFullName)
      )
    )
    .limit(1);

  if (existing[0]) {
    return NextResponse.json({ connection: existing[0], existing: true });
  }

  const [connection] = await db
    .insert(githubConnections)
    .values({
      userId: user.id,
      repoFullName: parsed.data.repoFullName,
      defaultBranch,
    })
    .returning();

  return NextResponse.json({ connection }, { status: 201 });
}
