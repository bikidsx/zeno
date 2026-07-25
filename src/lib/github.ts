import { headers } from "next/headers";
import { auth } from "@/lib/auth";

/**
 * GitHub API access using the token stored by Better Auth's GitHub OAuth.
 * `auth.api.getAccessToken` returns a valid (refreshed) token for the signed-in
 * user's linked GitHub account. Returns null if GitHub isn't connected.
 */

export async function getGitHubAccessToken(): Promise<string | null> {
  try {
    const res = await auth.api.getAccessToken({
      body: { providerId: "github" },
      headers: await headers(),
    });
    return (res as { accessToken?: string })?.accessToken ?? null;
  } catch {
    return null;
  }
}

export type GitHubRepo = {
  id: number;
  fullName: string;
  name: string;
  owner: string;
  private: boolean;
  defaultBranch: string;
  htmlUrl: string;
  language: string | null;
  updatedAt: string;
};

async function githubApi<T>(
  token: string,
  path: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`GitHub API ${res.status}: ${text.slice(0, 200)}`);
  }
  return (await res.json()) as T;
}

type RawRepo = {
  id: number;
  full_name: string;
  name: string;
  owner: { login: string };
  private: boolean;
  default_branch: string;
  html_url: string;
  language: string | null;
  updated_at: string;
};

function mapRepo(r: RawRepo): GitHubRepo {
  return {
    id: r.id,
    fullName: r.full_name,
    name: r.name,
    owner: r.owner?.login ?? r.full_name.split("/")[0],
    private: r.private,
    defaultBranch: r.default_branch,
    htmlUrl: r.html_url,
    language: r.language,
    updatedAt: r.updated_at,
  };
}

/** Repos the user can push to (owner + collaborator + org member), newest first. */
export async function listRepos(token: string): Promise<GitHubRepo[]> {
  const raw = await githubApi<RawRepo[]>(
    token,
    "/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member"
  );
  return raw.map(mapRepo);
}

export async function getRepo(
  token: string,
  fullName: string
): Promise<GitHubRepo> {
  return mapRepo(await githubApi<RawRepo>(token, `/repos/${fullName}`));
}
