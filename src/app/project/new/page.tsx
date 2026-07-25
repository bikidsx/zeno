"use client";

import { Button } from "@/components/ui/button";
import { signIn } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import {
  ArrowLeft,
  Globe,
  Loader2,
  Lock,
  Search,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";

type Repo = {
  id: number;
  fullName: string;
  name: string;
  owner: string;
  private: boolean;
  defaultBranch: string;
  language: string | null;
};

type Mode = "repo" | "blank";

export default function NewProjectPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("repo");
  const [connected, setConnected] = useState<boolean | null>(null);
  const [repos, setRepos] = useState<Repo[]>([]);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Repo | null>(null);
  const [name, setName] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/github/repos");
        const data = await res.json();
        setConnected(Boolean(data.connected));
        setRepos(data.repos ?? []);
      } catch {
        setConnected(false);
      }
    })();
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? repos.filter((r) => r.fullName.toLowerCase().includes(q)) : repos;
  }, [repos, query]);

  const connectGitHub = useCallback(() => {
    signIn.social({ provider: "github", callbackURL: "/project/new" });
  }, []);

  const createFromRepo = useCallback(async () => {
    if (!selected) return;
    setCreating(true);
    setError(null);
    try {
      const connRes = await fetch("/api/github/connections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repoFullName: selected.fullName }),
      });
      const connData = await connRes.json();
      if (!connRes.ok) throw new Error(connData.error ?? "Failed to connect repo.");

      const projRes = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: selected.name,
          repoConnectionId: connData.connection.id,
        }),
      });
      const projData = await projRes.json();
      if (!projRes.ok) throw new Error(projData.error ?? "Failed to create project.");
      router.push(`/project/${projData.project.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create project.");
      setCreating(false);
    }
  }, [selected, router]);

  const createBlank = useCallback(async () => {
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, baseUrl: baseUrl || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to create project.");
      router.push(`/project/${data.project.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create project.");
      setCreating(false);
    }
  }, [name, baseUrl, router]);

  return (
    <div className="bg-canvas min-h-screen">
      <header className="border-hairline bg-canvas sticky top-0 z-10 flex h-14 items-center border-b px-6">
        <Link
          href="/"
          className="text-body hover:text-ink inline-flex items-center gap-2 text-sm transition-colors"
        >
          <ArrowLeft className="size-4" />
          <span className="font-display text-ink font-bold tracking-[-0.03em]">Zeno</span>
        </Link>
      </header>

      <main className="mx-auto max-w-2xl px-6 py-10">
        <p className="eyebrow mb-2">New project</p>
        <h1 className="text-ink text-[26px] font-semibold tracking-[-0.04em]">
          Create a test project
        </h1>
        <p className="text-body mt-1.5 text-sm">
          Author E2E tests over a GitHub repo, or point at a URL.
        </p>

        {/* Mode switch */}
        <div className="mt-6 mb-5 flex gap-1">
          <ModeTab active={mode === "repo"} onClick={() => setMode("repo")}>
            From GitHub repo
          </ModeTab>
          <ModeTab active={mode === "blank"} onClick={() => setMode("blank")}>
            From a URL
          </ModeTab>
        </div>

        {mode === "repo" ? (
          <RepoPicker
            connected={connected}
            repos={filtered}
            query={query}
            setQuery={setQuery}
            selected={selected}
            setSelected={setSelected}
            onConnect={connectGitHub}
          />
        ) : (
          <BlankForm
            name={name}
            setName={setName}
            baseUrl={baseUrl}
            setBaseUrl={setBaseUrl}
          />
        )}

        {error && <p className="text-destructive mt-4 text-[13px]">{error}</p>}

        <div className="mt-6 flex justify-end">
          <Button
            className="bg-ink text-primary-foreground hover:bg-ink/90 h-10 rounded-[6px] px-5"
            disabled={
              creating ||
              (mode === "repo" ? !selected : !name.trim())
            }
            onClick={mode === "repo" ? createFromRepo : createBlank}
          >
            {creating && <Loader2 className="size-4 animate-spin" />}
            Create project
          </Button>
        </div>
      </main>
    </div>
  );
}

function ModeTab({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-[6px] px-3 py-1.5 text-[13px] font-medium transition-colors",
        active
          ? "bg-canvas-elevated border-hairline text-ink border"
          : "text-body hover:text-ink"
      )}
    >
      {children}
    </button>
  );
}

function RepoPicker({
  connected,
  repos,
  query,
  setQuery,
  selected,
  setSelected,
  onConnect,
}: {
  connected: boolean | null;
  repos: Repo[];
  query: string;
  setQuery: (v: string) => void;
  selected: Repo | null;
  setSelected: (r: Repo) => void;
  onConnect: () => void;
}) {
  if (connected === null) {
    return (
      <div className="text-mute flex items-center gap-2 py-10 text-sm">
        <Loader2 className="size-4 animate-spin" /> Checking GitHub…
      </div>
    );
  }

  if (!connected) {
    return (
      <div className="border-hairline bg-canvas-elevated flex flex-col items-center rounded-[12px] border p-8 text-center">
        <h3 className="text-ink text-[15px] font-semibold">Connect GitHub</h3>
        <p className="text-body mt-1.5 max-w-sm text-[13px] leading-5">
          Connect your GitHub account to pick a repository. Tests are authored on a
          new branch inside the repo.
        </p>
        <Button
          className="bg-ink text-primary-foreground hover:bg-ink/90 mt-4 h-9 rounded-[6px] px-4"
          onClick={onConnect}
        >
          Continue with GitHub
        </Button>
      </div>
    );
  }

  return (
    <div className="border-hairline bg-canvas-elevated overflow-hidden rounded-[12px] border">
      <div className="border-hairline flex items-center gap-2 border-b px-3 py-2">
        <Search className="text-mute size-4" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search repositories…"
          className="text-ink placeholder:text-faint w-full bg-transparent text-[13px] outline-none"
        />
      </div>
      <div className="max-h-80 overflow-auto">
        {repos.length === 0 ? (
          <p className="text-mute px-4 py-6 text-center text-[13px]">
            No repositories found.
          </p>
        ) : (
          repos.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setSelected(r)}
              className={cn(
                "flex w-full items-center justify-between gap-3 border-b border-hairline px-4 py-2.5 text-left transition-colors last:border-b-0",
                selected?.id === r.id
                  ? "bg-link-soft/40"
                  : "hover:bg-hairline-soft"
              )}
            >
              <div className="flex min-w-0 items-center gap-2">
                {r.private ? (
                  <Lock className="text-mute size-3.5 shrink-0" />
                ) : (
                  <Globe className="text-mute size-3.5 shrink-0" />
                )}
                <span className="text-ink truncate font-mono text-[13px]">
                  {r.fullName}
                </span>
              </div>
              {r.language && (
                <span className="text-mute shrink-0 text-[12px]">
                  {r.language}
                </span>
              )}
            </button>
          ))
        )}
      </div>
    </div>
  );
}

function BlankForm({
  name,
  setName,
  baseUrl,
  setBaseUrl,
}: {
  name: string;
  setName: (v: string) => void;
  baseUrl: string;
  setBaseUrl: (v: string) => void;
}) {
  const field =
    "border-hairline bg-canvas text-ink placeholder:text-faint focus:border-link/40 focus:ring-link/15 w-full rounded-[6px] border px-3 py-2 text-[14px] outline-none transition-all focus:ring-2";
  return (
    <div className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5">
        <span className="text-ink text-[13px] font-medium">Project name</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Checkout flow"
          autoFocus
          className={field}
        />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-ink text-[13px] font-medium">
          Base URL <span className="text-faint font-normal">optional</span>
        </span>
        <input
          value={baseUrl}
          onChange={(e) => setBaseUrl(e.target.value)}
          placeholder="https://app.example.com"
          className={`${field} font-mono`}
        />
      </label>
    </div>
  );
}
