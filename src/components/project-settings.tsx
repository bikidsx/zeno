"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { CheckCircle2, Loader2, Settings2 } from "lucide-react";
import { useCallback, useState } from "react";

type Settings = {
  baseUrl: string;
  startCommand: string;
  testDir: string;
  hasEnv: boolean;
};

export function ProjectSettings({ projectId }: { projectId: string }) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [baseUrl, setBaseUrl] = useState("");
  const [startCommand, setStartCommand] = useState("");
  const [testDir, setTestDir] = useState("tests");
  const [hasEnv, setHasEnv] = useState(false);
  const [envVars, setEnvVars] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const onOpenChange = useCallback(
    async (next: boolean) => {
      setOpen(next);
      setSaved(false);
      if (next && !loaded) {
        try {
          const res = await fetch(`/api/projects/${projectId}`);
          const data = await res.json();
          const p: Settings = data.project;
          setBaseUrl(p.baseUrl ?? "");
          setStartCommand(p.startCommand ?? "");
          setTestDir(p.testDir ?? "tests");
          setHasEnv(Boolean(p.hasEnv));
          setLoaded(true);
        } catch {
          /* ignore */
        }
      }
    },
    [projectId, loaded]
  );

  const save = useCallback(async () => {
    setSaving(true);
    setSaved(false);
    try {
      const body: Record<string, string> = {
        baseUrl,
        startCommand,
        testDir,
      };
      // Only send env if the user typed something (empty = leave untouched).
      if (envVars.trim()) body.envVars = envVars;
      const res = await fetch(`/api/projects/${projectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (res.ok) {
        setHasEnv(Boolean(data.project?.hasEnv));
        setEnvVars("");
        setSaved(true);
      }
    } finally {
      setSaving(false);
    }
  }, [projectId, baseUrl, startCommand, testDir, envVars]);

  const clearEnv = useCallback(async () => {
    await fetch(`/api/projects/${projectId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ envVars: "" }),
    });
    setHasEnv(false);
    setEnvVars("");
  }, [projectId]);

  const field =
    "border-hairline bg-canvas text-ink placeholder:text-faint focus:border-link/40 focus:ring-link/15 w-full rounded-[6px] border px-3 py-2 text-[13px] outline-none transition-all focus:ring-2";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger
        render={
          <Button
            variant="ghost"
            className="text-body h-8 rounded-[6px] px-2"
            aria-label="Project settings"
          />
        }
      >
        <Settings2 className="size-4" />
      </DialogTrigger>
      <DialogContent className="border-hairline bg-canvas-elevated max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-ink tracking-[-0.01em]">
            Project settings
          </DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-ink text-[13px] font-medium">Base URL</span>
            <input
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://app.example.com (or the sandbox dev URL)"
              className={`${field} font-mono`}
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-ink text-[13px] font-medium">
                Start command
              </span>
              <input
                value={startCommand}
                onChange={(e) => setStartCommand(e.target.value)}
                placeholder="npm run dev"
                className={`${field} font-mono`}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-ink text-[13px] font-medium">Test dir</span>
              <input
                value={testDir}
                onChange={(e) => setTestDir(e.target.value)}
                placeholder="tests"
                className={`${field} font-mono`}
              />
            </label>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-ink text-[13px] font-medium">
                Environment (.env)
              </span>
              {hasEnv && (
                <button
                  type="button"
                  onClick={clearEnv}
                  className="text-mute hover:text-destructive text-[12px]"
                >
                  Clear stored env
                </button>
              )}
            </div>
            <textarea
              value={envVars}
              onChange={(e) => setEnvVars(e.target.value)}
              rows={7}
              placeholder={
                hasEnv
                  ? "•••• env stored — paste to replace ••••\nVITE_API_URL=…"
                  : "VITE_API_URL=https://api.example.com\nVITE_STRIPE_PUBLISHABLE_KEY=pk_live_…"
              }
              className={`${field} resize-y font-mono`}
              spellCheck={false}
            />
            <p className="text-mute text-[12px]">
              Written as <code className="font-mono">.env</code> in the repo when
              the sandbox boots (encrypted at rest). Never committed.
            </p>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-end gap-3">
          {saved && (
            <span className="text-body inline-flex items-center gap-1.5 text-[13px]">
              <CheckCircle2 className="text-link size-4" /> Saved
            </span>
          )}
          <Button
            className="bg-ink text-primary-foreground hover:bg-ink/90 h-9 rounded-[6px] px-4"
            onClick={save}
            disabled={saving}
          >
            {saving && <Loader2 className="size-4 animate-spin" />}
            Save settings
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
