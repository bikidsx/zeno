import { NextResponse } from "next/server";
import { getGitHubAccessToken, listRepos } from "@/lib/github";
import { getSessionUser } from "@/lib/session-user";

export const runtime = "nodejs";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const token = await getGitHubAccessToken();
  if (!token) {
    // GitHub not connected (or OAuth not configured).
    return NextResponse.json({ connected: false, repos: [] });
  }

  try {
    const repos = await listRepos(token);
    return NextResponse.json({ connected: true, repos });
  } catch (e) {
    return NextResponse.json(
      { connected: true, repos: [], error: e instanceof Error ? e.message : "GitHub error" },
      { status: 200 }
    );
  }
}
