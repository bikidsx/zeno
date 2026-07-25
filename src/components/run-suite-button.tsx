"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { CheckCircle2, FileCode, Loader2, Play, XCircle } from "lucide-react";
import { useCallback, useState } from "react";

type TestResult = {
  title: string;
  status: string;
  durationMs: number;
  error?: string;
};
type RunSummary = {
  ok: boolean;
  stats: { expected: number; unexpected: number; flaky: number; skipped: number };
  durationMs: number;
  tests: TestResult[];
};

export function RunSuiteButton({ projectId }: { projectId: string }) {
  const [open, setOpen] = useState(false);
  const [specs, setSpecs] = useState<{ name: string; size: number }[]>([]);
  const [running, setRunning] = useState(false);
  const [summary, setSummary] = useState<RunSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSpecs = useCallback(async () => {
    try {
      const res = await fetch(`/api/projects/${projectId}`);
      const data = await res.json();
      setSpecs(data.specs ?? []);
    } catch {
      setSpecs([]);
    }
  }, [projectId]);

  const onOpenChange = useCallback(
    (next: boolean) => {
      setOpen(next);
      if (next) {
        setSummary(null);
        setError(null);
        loadSpecs();
      }
    },
    [loadSpecs]
  );

  const run = useCallback(async () => {
    setRunning(true);
    setError(null);
    setSummary(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/run`, {
        method: "POST",
      });
      const data = await res.json();
      if (data.error) setError(data.detail ? `${data.error}\n${data.detail}` : data.error);
      else setSummary(data as RunSummary);
      await loadSpecs();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Run failed.");
    } finally {
      setRunning(false);
    }
  }, [projectId, loadSpecs]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger
        render={
          <Button className="bg-ink text-primary-foreground hover:bg-ink/90 h-8 rounded-[6px] px-3" />
        }
      >
        <Play className="size-3.5" />
        Run suite
      </DialogTrigger>
      <DialogContent className="border-hairline bg-canvas-elevated max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-ink tracking-[-0.01em]">
            Test suite
          </DialogTitle>
        </DialogHeader>

        {/* Spec list */}
        <div className="mb-3">
          <p className="eyebrow mb-2">Specs ({specs.length})</p>
          {specs.length === 0 ? (
            <p className="text-mute text-[13px]">
              No specs yet. Author a test in the chat to generate one.
            </p>
          ) : (
            <ul className="flex flex-col gap-1">
              {specs.map((s) => (
                <li
                  key={s.name}
                  className="text-body flex items-center gap-2 text-[13px]"
                >
                  <FileCode className="text-mute size-3.5" />
                  <span className="font-mono">{s.name}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Results */}
        {summary && (
          <div className="border-hairline mb-3 rounded-[8px] border p-3">
            <div className="mb-2 flex items-center gap-3 text-[13px]">
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 font-medium",
                  summary.ok ? "text-link" : "text-destructive"
                )}
              >
                {summary.ok ? (
                  <CheckCircle2 className="size-4" />
                ) : (
                  <XCircle className="size-4" />
                )}
                {summary.ok ? "All passed" : "Failures"}
              </span>
              <span className="text-mute">
                {summary.stats.expected} passed · {summary.stats.unexpected} failed
                {summary.stats.skipped ? ` · ${summary.stats.skipped} skipped` : ""}
                {" · "}
                {(summary.durationMs / 1000).toFixed(1)}s
              </span>
            </div>
            <ul className="flex flex-col gap-1.5">
              {summary.tests.map((t, i) => (
                <li key={i} className="text-[13px]">
                  <span className="inline-flex items-center gap-1.5">
                    {t.status === "passed" ? (
                      <CheckCircle2 className="text-link size-3.5" />
                    ) : (
                      <XCircle className="text-destructive size-3.5" />
                    )}
                    <span className="text-ink">{t.title}</span>
                  </span>
                  {t.error && (
                    <pre className="text-destructive mt-1 ml-5 overflow-auto font-mono text-[11px] leading-4">
                      {t.error}
                    </pre>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {error && (
          <pre className="text-destructive border-hairline mb-3 overflow-auto whitespace-pre-wrap rounded-[8px] border p-2 font-mono text-[12px]">
            {error}
          </pre>
        )}

        <div className="flex justify-end">
          <Button
            className="bg-ink text-primary-foreground hover:bg-ink/90 h-9 rounded-[6px] px-4"
            onClick={run}
            disabled={running || specs.length === 0}
          >
            {running ? (
              <>
                <Loader2 className="size-4 animate-spin" /> Running…
              </>
            ) : (
              <>
                <Play className="size-3.5" /> Run all
              </>
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
