"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import {
  Check,
  FileText,
  GitBranch,
  GitCommitHorizontal,
  Loader2,
  Play,
  Plus,
  Upload,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";

type Git = {
  ready: boolean;
  status?: string;
  branch?: string;
  appUrl?: string | null;
  changedCount?: number;
  ahead?: number;
};

export function GitControls({
  projectId,
  repoFullName,
}: {
  projectId: string;
  repoFullName: string;
}) {
  const [git, setGit] = useState<Git | null>(null);
  const [booting, setBooting] = useState(false);
  const [branches, setBranches] = useState<string[]>([]);
  const [newBranch, setNewBranch] = useState("");
  const [commitOpen, setCommitOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [logsOpen, setLogsOpen] = useState(false);
  const [logs, setLogs] = useState("");

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/projects/${projectId}/sandbox/git`);
      setGit(await res.json());
    } catch {
      /* ignore */
    }
  }, [projectId]);

  const fetchLogs = useCallback(async () => {
    try {
      const res = await fetch(`/api/projects/${projectId}/sandbox/logs`);
      const data = await res.json();
      setLogs(data.log || "(waiting for output…)");
    } catch {
      /* ignore */
    }
  }, [projectId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // While booting: tail logs + poll readiness every 2s (stops when ready).
  useEffect(() => {
    if (!booting) return;
    let elapsed = 0;
    const t = setInterval(async () => {
      elapsed += 2;
      await Promise.all([fetchLogs(), refresh()]);
      // Safety: stop the spinner after 6 min (logs stay visible).
      if (elapsed > 360) setBooting(false);
    }, 2000);
    return () => clearInterval(t);
  }, [booting, fetchLogs, refresh]);

  useEffect(() => {
    if (git?.ready) setBooting(false);
  }, [git?.ready]);

  const startSandbox = useCallback(async () => {
    setBooting(true);
    setError(null);
    setLogsOpen(true);
    setLogs("Creating sandbox and cloning repo…");
    try {
      const res = await fetch(`/api/projects/${projectId}/sandbox`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ boot: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to start sandbox.");
        setBooting(false);
      }
      // On success the boot runs in the background; the poll effect tails logs
      // and flips to ready when the dev server responds.
      await Promise.all([fetchLogs(), refresh()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to start sandbox.");
      setBooting(false);
    }
  }, [projectId, refresh, fetchLogs]);

  const viewLogs = useCallback(async () => {
    setLogsOpen(true);
    setLogs("Loading…");
    await fetchLogs();
  }, [fetchLogs]);

  const loadBranches = useCallback(async () => {
    const res = await fetch(`/api/projects/${projectId}/branches`);
    const data = await res.json();
    setBranches(data.branches ?? []);
  }, [projectId]);

  const switchBranch = useCallback(
    async (name: string, create: boolean) => {
      setBusy("branch");
      setError(null);
      try {
        const res = await fetch(`/api/projects/${projectId}/branches`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, create }),
        });
        const data = await res.json();
        if (!res.ok) setError(data.error ?? "Branch failed.");
        setNewBranch("");
        await refresh();
      } finally {
        setBusy(null);
      }
    },
    [projectId, refresh]
  );

  const commit = useCallback(async () => {
    if (!message.trim()) return;
    setBusy("commit");
    setError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/sandbox/commit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error ?? "Commit failed.");
      setCommitOpen(false);
      setMessage("");
      await refresh();
    } finally {
      setBusy(null);
    }
  }, [projectId, message, refresh]);

  const push = useCallback(async () => {
    setBusy("push");
    setError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/sandbox/push`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) setError(data.error ?? "Push failed.");
      await refresh();
    } finally {
      setBusy(null);
    }
  }, [projectId, refresh]);

  const changed = git?.changedCount ?? 0;
  const ahead = git?.ahead ?? 0;

  return (
    <div className="flex items-center gap-2">
      {/* Repo name */}
      <span className="text-mute inline-flex items-center gap-1.5 text-[13px]">
        <GitBranch className="size-3.5" />
        <span className="font-mono">{repoFullName}</span>
      </span>

      {!git?.ready ? (
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            className="border-hairline text-ink h-8 rounded-[6px]"
            onClick={startSandbox}
            disabled={booting}
          >
            {booting ? (
              <>
                <Loader2 className="size-3.5 animate-spin" />
                Booting…
              </>
            ) : git?.status === "error" ? (
              <>
                <Play className="size-3.5" />
                Retry boot
              </>
            ) : (
              <>
                <Play className="size-3.5" />
                Start sandbox
              </>
            )}
          </Button>
          {!booting && git?.status === "error" && (
            <>
              <span className="text-destructive text-[12px]">
                App didn&apos;t start
              </span>
              <button
                type="button"
                onClick={viewLogs}
                className="text-link hover:text-link-deep inline-flex items-center gap-1 text-[12px]"
              >
                <FileText className="size-3.5" /> View logs
              </button>
            </>
          )}
          {booting && (
            <>
              <span className="text-mute text-[12px]">
                installing + starting dev server…
              </span>
              <button
                type="button"
                onClick={viewLogs}
                className="text-link hover:text-link-deep inline-flex items-center gap-1 text-[12px]"
              >
                <FileText className="size-3.5" /> View logs
              </button>
            </>
          )}
        </div>
      ) : (
        <>
          {/* Branch dropdown */}
          <DropdownMenu onOpenChange={(o) => o && loadBranches()}>
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  className="border-hairline bg-canvas-elevated text-ink hover:bg-hairline-soft inline-flex h-8 items-center gap-1.5 rounded-[6px] border px-2.5 text-[13px]"
                />
              }
            >
              <GitBranch className="text-mute size-3.5" />
              <span className="font-mono">{git.branch}</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="min-w-56">
              <DropdownMenuGroup>
                <DropdownMenuLabel className="eyebrow">Branches</DropdownMenuLabel>
                {branches.map((b) => (
                  <DropdownMenuItem
                    key={b}
                    onClick={() => switchBranch(b, false)}
                    className="flex items-center justify-between gap-2"
                  >
                    <span className="truncate font-mono text-[12px]">{b}</span>
                    {b === git.branch && <Check className="text-link size-3.5" />}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <div className="flex items-center gap-1.5 px-2 py-1.5">
                <input
                  value={newBranch}
                  onChange={(e) => setNewBranch(e.target.value)}
                  placeholder="new-branch"
                  className="border-hairline bg-canvas text-ink w-full rounded-[4px] border px-2 py-1 font-mono text-[12px] outline-none"
                />
                <Button
                  size="icon-sm"
                  className="bg-ink text-primary-foreground size-6 rounded-[4px]"
                  disabled={!newBranch.trim() || busy === "branch"}
                  onClick={() => switchBranch(newBranch.trim(), true)}
                  aria-label="Create branch"
                >
                  <Plus className="size-3.5" />
                </Button>
              </div>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Changed count */}
          {changed > 0 && (
            <span className="text-mute text-[12px]">{changed} changed</span>
          )}

          {/* Commit */}
          <Button
            variant="outline"
            className="border-hairline text-ink h-8 rounded-[6px]"
            disabled={changed === 0}
            onClick={() => setCommitOpen(true)}
          >
            <GitCommitHorizontal className="size-3.5" />
            Commit
          </Button>

          {/* Push (when there are unpushed commits) */}
          {ahead > 0 && (
            <Button
              className="bg-ink text-primary-foreground hover:bg-ink/90 h-8 rounded-[6px]"
              onClick={push}
              disabled={busy === "push"}
            >
              {busy === "push" ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Upload className="size-3.5" />
              )}
              Push {ahead}
            </Button>
          )}
        </>
      )}

      {error && (
        <span className="text-destructive max-w-[220px] truncate text-[12px]" title={error}>
          {error}
        </span>
      )}

      {/* Commit dialog */}
      <Dialog open={commitOpen} onOpenChange={setCommitOpen}>
        <DialogContent className="border-hairline bg-canvas-elevated max-w-md">
          <DialogHeader>
            <DialogTitle className="text-ink tracking-[-0.01em]">
              Commit changes
            </DialogTitle>
          </DialogHeader>
          <p className="text-body mb-3 text-[13px]">
            {changed} file{changed === 1 ? "" : "s"} on{" "}
            <span className="font-mono">{git?.branch}</span>
          </p>
          <input
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && message.trim()) commit();
            }}
            autoFocus
            placeholder="test: add checkout e2e spec"
            className="border-hairline bg-canvas text-ink placeholder:text-faint focus:border-link/40 focus:ring-link/15 w-full rounded-[6px] border px-3 py-2 text-[13px] outline-none focus:ring-2"
          />
          <div className="mt-4 flex justify-end">
            <Button
              className="bg-ink text-primary-foreground hover:bg-ink/90 h-9 rounded-[6px] px-4"
              onClick={commit}
              disabled={!message.trim() || busy === "commit"}
            >
              {busy === "commit" && <Loader2 className="size-4 animate-spin" />}
              Commit
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Dev server logs */}
      <Dialog open={logsOpen} onOpenChange={setLogsOpen}>
        <DialogContent className="border-hairline bg-canvas-elevated max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-ink tracking-[-0.01em]">
              Sandbox dev server logs
            </DialogTitle>
          </DialogHeader>
          <pre className="border-hairline bg-canvas text-ink max-h-96 overflow-auto rounded-[8px] border p-3 font-mono text-[11px] leading-4">
            {logs}
          </pre>
          <p className="text-mute mt-2 text-[12px]">
            The dev server must listen on <code className="font-mono">0.0.0.0:3100</code>.
            Set a custom <strong>Start command</strong> in project settings if needed
            (e.g. <code className="font-mono">npm run dev -- --host 0.0.0.0 --port 3100</code>).
          </p>
        </DialogContent>
      </Dialog>
    </div>
  );
}
