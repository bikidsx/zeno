"use client";

import { Button } from "@/components/ui/button";
import {
  CodeBlock,
  CodeBlockCopyButton,
  CodeBlockFilename,
  CodeBlockHeader,
} from "@/components/ai-elements/code-block";
import { cn } from "@/lib/utils";
import { ArrowRight, Code2, FileCode, Loader2, Lock, Monitor, Radio, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

export type BrowserFrame = {
  url: string;
  title: string;
  screenshot: string;
  caption: string;
  spec: string;
  seq: number;
};

type Tab = "browser" | "spec";

/**
 * Right panel. Two tabs:
 *  - Browser: the agent's live browser (streamed screenshots). The URL bar opens
 *    a page in the agent's real Playwright browser (not an iframe).
 *  - Spec: the Playwright spec being written, updated live as steps are recorded.
 */
export function BrowserView({
  frame,
  baseUrl,
  sessionId,
  projectId,
}: {
  frame: BrowserFrame | null;
  baseUrl?: string;
  sessionId: string;
  projectId: string;
}) {
  const [tab, setTab] = useState<Tab>("browser");
  const [input, setInput] = useState(baseUrl ?? "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const live = Boolean(frame?.screenshot);
  const hasSpec = Boolean(frame?.spec);

  async function openInAgent(raw: string) {
    const url = raw.trim();
    if (!url) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/session/${sessionId}/navigate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = await res.json();
      if (data.error) setError(data.error);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to open URL.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="flex min-w-0 flex-1 flex-col bg-canvas p-4">
      {/* Tab switch */}
      <div className="mb-3 flex items-center gap-1">
        <TabButton active={tab === "browser"} onClick={() => setTab("browser")}>
          <Monitor className="size-3.5" />
          Browser
          {live && <span className="bg-badge-success ml-1 size-1.5 rounded-full" />}
        </TabButton>
        <TabButton active={tab === "spec"} onClick={() => setTab("spec")}>
          <Code2 className="size-3.5" />
          Spec
          {hasSpec && <span className="bg-badge-success ml-1 size-1.5 rounded-full" />}
        </TabButton>
      </div>

      <div className="bg-canvas-elevated border-hairline flex min-h-0 flex-1 flex-col overflow-hidden rounded-[12px] border shadow-[0px_1px_1px_rgba(0,0,0,0.04)]">
        {tab === "browser" ? (
          <>
            {/* Chrome */}
            <div className="border-hairline flex items-center gap-3 border-b px-4 py-2.5">
              <div className="flex items-center gap-1.5" aria-hidden>
                <span className="size-3 rounded-full bg-[#ff5f57]" />
                <span className="size-3 rounded-full bg-[#febc2e]" />
                <span className="size-3 rounded-full bg-[#28c840]" />
              </div>
              <form
                className="flex flex-1 items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  openInAgent(input);
                }}
              >
                <div className="border-hairline bg-canvas focus-within:border-link/40 focus-within:ring-link/15 flex flex-1 items-center gap-2 rounded-[6px] border px-2.5 py-1.5 transition-all focus-within:ring-2">
                  <Lock className="text-mute size-3.5 shrink-0" />
                  <input
                    value={live && !input ? frame!.url : input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Open a URL in the agent's browser…"
                    className="text-ink placeholder:text-faint w-full bg-transparent font-mono text-[13px] outline-none"
                    spellCheck={false}
                  />
                </div>
                {live && (
                  <span className="text-link inline-flex items-center gap-1.5 text-[12px] font-medium">
                    <Radio className="size-3.5 animate-pulse" />
                    Live
                  </span>
                )}
                <Button
                  type="submit"
                  disabled={loading}
                  className="bg-ink text-primary-foreground hover:bg-ink/90 h-7 rounded-[6px] px-2.5 text-[13px]"
                >
                  {loading ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <>
                      Open
                      <ArrowRight className="size-3.5" />
                    </>
                  )}
                </Button>
              </form>
            </div>

            {/* Viewport */}
            <div className="relative min-h-0 flex-1 bg-canvas">
              {live ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={frame!.screenshot}
                  alt={frame!.caption}
                  className="size-full object-contain object-top"
                />
              ) : (
                <BrowserEmpty error={error} loading={loading} />
              )}
              {live && frame?.caption && (
                <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2">
                  <span className="bg-ink/85 rounded-[6px] px-2.5 py-1 font-mono text-[11px] text-white">
                    {frame.caption}
                  </span>
                </div>
              )}
            </div>
          </>
        ) : (
          <SpecView projectId={projectId} frame={frame} />
        )}
      </div>
    </section>
  );
}

function TabButton({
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
        "inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1.5 text-[13px] font-medium transition-colors",
        active
          ? "bg-canvas-elevated border-hairline text-ink border shadow-[0px_1px_1px_rgba(0,0,0,0.04)]"
          : "text-body hover:text-ink"
      )}
    >
      {children}
    </button>
  );
}

function BrowserEmpty({
  error,
  loading,
}: {
  error: string | null;
  loading: boolean;
}) {
  return (
    <div className="flex size-full flex-col items-center justify-center px-8 text-center">
      <div className="border-hairline bg-canvas-elevated mb-5 flex size-14 items-center justify-center rounded-[12px] border">
        {loading ? (
          <Loader2 className="text-mute size-6 animate-spin" />
        ) : (
          <Monitor className="text-mute size-6" />
        )}
      </div>
      <p className="eyebrow mb-2">Browser view</p>
      <h2 className="text-ink max-w-sm text-[20px] leading-7 font-semibold tracking-[-0.02em]">
        The agent&apos;s browser appears here
      </h2>
      <p className="text-body mt-2 max-w-sm text-sm leading-6">
        Open a URL above, or just describe a flow in the chat. As the agent
        navigates and interacts, you&apos;ll see its live browser here.
      </p>
      {error && <p className="text-destructive mt-3 text-[13px]">{error}</p>}
    </div>
  );
}

const LIVE = "__live__";

function SpecView({
  projectId,
  frame,
}: {
  projectId: string;
  frame: BrowserFrame | null;
}) {
  const liveSpec = frame?.spec ?? "";
  const savedCaption = frame?.caption ?? "";

  const [files, setFiles] = useState<{ name: string; size: number }[]>([]);
  const [selected, setSelected] = useState<string>(LIVE);
  const [content, setContent] = useState<string>("");
  const [loading, setLoading] = useState(false);

  const loadList = useCallback(async () => {
    try {
      const res = await fetch(`/api/projects/${projectId}`);
      const data = await res.json();
      setFiles(data.specs ?? []);
    } catch {
      setFiles([]);
    }
  }, [projectId]);

  const deleteFile = useCallback(
    async (name: string) => {
      if (!confirm(`Delete ${name}? This removes the spec file from disk.`)) {
        return;
      }
      try {
        await fetch(
          `/api/projects/${projectId}/spec?file=${encodeURIComponent(name)}`,
          { method: "DELETE" }
        );
      } catch {
        /* ignore */
      }
      if (selected === name) setSelected(LIVE);
      loadList();
    },
    [projectId, selected, loadList]
  );

  // Load the list on mount and whenever a spec is saved (caption "saved …").
  useEffect(() => {
    loadList();
  }, [loadList]);
  useEffect(() => {
    if (/^(saved|wrote) /.test(savedCaption)) loadList();
  }, [savedCaption, loadList]);

  // Fetch content when a saved file is selected.
  useEffect(() => {
    if (selected === LIVE) return;
    let cancelled = false;
    setLoading(true);
    fetch(`/api/projects/${projectId}/spec?file=${encodeURIComponent(selected)}`)
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled) setContent(d.content ?? "");
      })
      .catch(() => !cancelled && setContent(""))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [selected, projectId]);

  const hasLive = Boolean(liveSpec);
  const code = selected === LIVE ? liveSpec : content;
  const filename = selected === LIVE ? "draft.spec.ts" : selected;
  const isEmpty = !hasLive && files.length === 0;

  if (isEmpty) {
    return (
      <div className="flex size-full flex-col items-center justify-center px-8 text-center">
        <div className="border-hairline bg-canvas-elevated mb-5 flex size-14 items-center justify-center rounded-[12px] border">
          <Code2 className="text-mute size-6" />
        </div>
        <p className="eyebrow mb-2">Spec</p>
        <h2 className="text-ink max-w-sm text-[20px] leading-7 font-semibold tracking-[-0.02em]">
          Your Playwright specs build here
        </h2>
        <p className="text-body mt-2 max-w-sm text-sm leading-6">
          As the agent performs actions and adds assertions, the generated
          Playwright test appears here and is saved to the project.
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1">
      {/* File list */}
      <div className="border-hairline bg-canvas w-56 shrink-0 overflow-auto border-r p-2">
        <p className="eyebrow px-2 py-1.5">Specs</p>
        {hasLive && (
          <SpecListItem
            active={selected === LIVE}
            onClick={() => setSelected(LIVE)}
            label="Draft (recording…)"
            live
          />
        )}
        {files.map((f) => (
          <SpecListItem
            key={f.name}
            active={selected === f.name}
            onClick={() => setSelected(f.name)}
            onDelete={() => deleteFile(f.name)}
            label={f.name}
          />
        ))}
        {files.length === 0 && !hasLive && (
          <p className="text-mute px-2 py-1 text-[12px]">No specs yet.</p>
        )}
      </div>

      {/* Code */}
      <div className="min-h-0 flex-1 overflow-auto">
        {loading ? (
          <div className="text-mute flex h-full items-center justify-center gap-2 text-sm">
            <Loader2 className="size-4 animate-spin" /> Loading…
          </div>
        ) : code ? (
          <CodeBlock code={code} language="typescript" showLineNumbers>
            <CodeBlockHeader>
              <CodeBlockFilename>{filename}</CodeBlockFilename>
              <CodeBlockCopyButton />
            </CodeBlockHeader>
          </CodeBlock>
        ) : (
          <div className="text-mute flex h-full items-center justify-center text-sm">
            Select a spec to view.
          </div>
        )}
      </div>
    </div>
  );
}

function SpecListItem({
  active,
  onClick,
  onDelete,
  label,
  live,
}: {
  active: boolean;
  onClick: () => void;
  onDelete?: () => void;
  label: string;
  live?: boolean;
}) {
  return (
    <div
      className={cn(
        "group flex w-full items-center gap-2 rounded-[6px] pr-1 transition-colors",
        active
          ? "bg-canvas-elevated border-hairline text-ink border"
          : "text-body hover:bg-hairline-soft"
      )}
    >
      <button
        type="button"
        onClick={onClick}
        className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left"
      >
        {live ? (
          <span className="bg-badge-success size-2 shrink-0 rounded-full" />
        ) : (
          <FileCode className="text-mute size-3.5 shrink-0" />
        )}
        <span className="truncate font-mono text-[12px]">{label}</span>
      </button>
      {onDelete && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          aria-label={`Delete ${label}`}
          className="text-mute hover:text-destructive hover:bg-hairline shrink-0 rounded-[4px] p-1 opacity-0 transition-all group-hover:opacity-100"
        >
          <Trash2 className="size-3.5" />
        </button>
      )}
    </div>
  );
}
