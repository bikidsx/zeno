"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Loader2,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

type ProviderId = "openai" | "google";

type ModelOption = { id: string; label: string; hint?: string };

type CatalogEntry = {
  id: ProviderId;
  label: string;
  description: string;
  apiKeyEnvVar: string;
  supportsBaseURL: boolean;
  apiKeyUrl: string;
  keyPlaceholder: string;
  models: ModelOption[];
  defaultModel: string;
};

type ProviderState = {
  id: ProviderId;
  hasStoredKey: boolean;
  hasEnvKey: boolean;
  maskedKey: string;
  keySource: "stored" | "env" | "none";
  baseURL: string;
  defaultModel: string;
};

type ConfigResponse = {
  catalog: Record<ProviderId, CatalogEntry>;
  activeProvider: ProviderId | null;
  activeModel: string | null;
  providers: ProviderState[];
};

type TestState = { status: "idle" | "testing" | "ok" | "error"; message?: string };

type Draft = {
  apiKey: string; // "" means untouched unless clearKey
  clearKey: boolean;
  baseURL: string;
  model: string;
  test: TestState;
};

const CUSTOM = "__custom__";

export default function SetupPage() {
  const [config, setConfig] = useState<ConfigResponse | null>(null);
  const [drafts, setDrafts] = useState<Record<ProviderId, Draft> | null>(null);
  const [activeProvider, setActiveProvider] = useState<ProviderId | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const hydrate = useCallback((data: ConfigResponse) => {
    setConfig((prev) =>
      data.catalog
        ? data
        : prev
          ? { ...data, catalog: prev.catalog }
          : data
    );
    setActiveProvider(data.activeProvider);
    const next = {} as Record<ProviderId, Draft>;
    for (const p of data.providers) {
      next[p.id] = {
        apiKey: "",
        clearKey: false,
        baseURL: p.baseURL,
        model: p.defaultModel,
        test: { status: "idle" },
      };
    }
    setDrafts(next);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/config");
        if (!res.ok) throw new Error(`Failed to load config (${res.status})`);
        hydrate((await res.json()) as ConfigResponse);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load config.");
      }
    })();
  }, [hydrate]);

  const updateDraft = useCallback(
    (id: ProviderId, patch: Partial<Draft>) => {
      setDrafts((prev) =>
        prev ? { ...prev, [id]: { ...prev[id], ...patch } } : prev
      );
    },
    []
  );

  const testConnection = useCallback(
    async (id: ProviderId) => {
      if (!drafts) return;
      const draft = drafts[id];
      updateDraft(id, { test: { status: "testing" } });
      try {
        const res = await fetch("/api/config/test", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider: id,
            modelId: draft.model,
            apiKey: draft.apiKey || undefined,
            baseURL: draft.baseURL || undefined,
          }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          error?: string;
          sample?: string;
        };
        updateDraft(id, {
          test: data.ok
            ? { status: "ok", message: `Connected — replied “${data.sample}”` }
            : { status: "error", message: data.error ?? "Connection failed." },
        });
      } catch (e) {
        updateDraft(id, {
          test: {
            status: "error",
            message: e instanceof Error ? e.message : "Connection failed.",
          },
        });
      }
    },
    [drafts, updateDraft]
  );

  const save = useCallback(async () => {
    if (!drafts || !config) return;
    setSaving(true);
    setSaveMsg(null);
    setError(null);
    try {
      const providers: Record<string, unknown> = {};
      for (const p of config.providers) {
        const d = drafts[p.id];
        providers[p.id] = {
          apiKey: d.clearKey ? "" : d.apiKey ? d.apiKey : undefined,
          baseURL: d.baseURL,
          defaultModel: d.model,
        };
      }
      const res = await fetch("/api/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          activeProvider,
          activeModel: activeProvider ? drafts[activeProvider].model : null,
          providers,
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? `Save failed (${res.status})`);
      }
      hydrate((await res.json()) as ConfigResponse);
      setSaveMsg("Settings saved.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  }, [drafts, config, activeProvider, hydrate]);

  if (error && !config) {
    return (
      <Shell>
        <p className="text-destructive text-sm">{error}</p>
      </Shell>
    );
  }

  if (!config || !drafts) {
    return (
      <Shell>
        <div className="text-mute flex items-center gap-2 text-sm">
          <Loader2 className="size-4 animate-spin" /> Loading settings…
        </div>
      </Shell>
    );
  }

  const catalogEntries = config.providers.map((p) => config.catalog[p.id]);

  return (
    <Shell>
      <div className="mb-8">
        <p className="eyebrow mb-2">Setup</p>
        <h1 className="text-ink text-[28px] leading-9 font-semibold tracking-[-0.04em]">
          Model providers
        </h1>
        <p className="text-body mt-2 max-w-xl text-sm leading-6">
          Configure the AI providers that power test authoring. Keys are stored
          locally in{" "}
          <code className="text-ink font-mono text-[13px]">
            .e2e/config.local.json
          </code>{" "}
          (gitignored) and can also be supplied via environment variables.
        </p>
      </div>

      <div className="flex flex-col gap-4">
        {catalogEntries.map((entry) => {
          const state = config.providers.find((p) => p.id === entry.id)!;
          const draft = drafts[entry.id];
          const isActive = activeProvider === entry.id;
          const catalogIds = entry.models.map((m) => m.id);
          const selectValue = catalogIds.includes(draft.model)
            ? draft.model
            : CUSTOM;

          return (
            <section
              key={entry.id}
              className={cn(
                "bg-canvas-elevated rounded-[12px] border p-5 transition-colors",
                isActive ? "border-ink/30" : "border-hairline"
              )}
            >
              {/* Header */}
              <div className="mb-4 flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-ink text-[15px] font-semibold tracking-[-0.01em]">
                      {entry.label}
                    </h2>
                    <KeyBadge state={state} />
                  </div>
                  <p className="text-body mt-1 text-[13px] leading-5">
                    {entry.description}
                  </p>
                </div>
                <label className="text-body flex shrink-0 cursor-pointer items-center gap-2 text-[13px]">
                  <input
                    type="radio"
                    name="active-provider"
                    checked={isActive}
                    onChange={() => setActiveProvider(entry.id)}
                    className="accent-ink size-3.5"
                  />
                  Use for authoring
                </label>
              </div>

              {/* API key */}
              <Field
                label="API key"
                hint={
                  <a
                    href={entry.apiKeyUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-link hover:text-link-deep inline-flex items-center gap-1"
                  >
                    Get a key <ExternalLink className="size-3" />
                  </a>
                }
              >
                <input
                  type="password"
                  autoComplete="off"
                  value={draft.apiKey}
                  disabled={draft.clearKey}
                  onChange={(e) =>
                    updateDraft(entry.id, {
                      apiKey: e.target.value,
                      test: { status: "idle" },
                    })
                  }
                  placeholder={
                    state.keySource === "stored"
                      ? `Stored: ${state.maskedKey} — type to replace`
                      : state.keySource === "env"
                        ? `From ${entry.apiKeyEnvVar}: ${state.maskedKey} — type to override`
                        : entry.keyPlaceholder
                  }
                  className={fieldClass}
                />
                <div className="mt-1.5 flex items-center gap-3">
                  {state.hasStoredKey && (
                    <label className="text-mute flex cursor-pointer items-center gap-1.5 text-[12px]">
                      <input
                        type="checkbox"
                        checked={draft.clearKey}
                        onChange={(e) =>
                          updateDraft(entry.id, {
                            clearKey: e.target.checked,
                            apiKey: "",
                          })
                        }
                        className="accent-ink size-3"
                      />
                      Remove stored key
                    </label>
                  )}
                  {state.hasEnvKey && (
                    <span className="text-mute text-[12px]">
                      {entry.apiKeyEnvVar} detected in environment
                    </span>
                  )}
                </div>
              </Field>

              {/* Model */}
              <Field label="Default model">
                <select
                  value={selectValue}
                  onChange={(e) => {
                    const v = e.target.value;
                    updateDraft(entry.id, {
                      model: v === CUSTOM ? "" : v,
                      test: { status: "idle" },
                    });
                  }}
                  className={cn(fieldClass, "font-mono")}
                >
                  {entry.models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                      {m.hint ? ` — ${m.hint}` : ""}
                    </option>
                  ))}
                  <option value={CUSTOM}>Custom model ID…</option>
                </select>
                {selectValue === CUSTOM && (
                  <input
                    type="text"
                    value={draft.model}
                    onChange={(e) =>
                      updateDraft(entry.id, {
                        model: e.target.value,
                        test: { status: "idle" },
                      })
                    }
                    placeholder="Enter an exact model ID"
                    className={cn(fieldClass, "mt-2 font-mono")}
                  />
                )}
              </Field>

              {/* Base URL */}
              {entry.supportsBaseURL && (
                <Field
                  label="Base URL"
                  hint={<span className="text-faint">optional</span>}
                >
                  <input
                    type="text"
                    value={draft.baseURL}
                    onChange={(e) =>
                      updateDraft(entry.id, { baseURL: e.target.value })
                    }
                    placeholder="Custom / proxy endpoint (leave blank for default)"
                    className={cn(fieldClass, "font-mono")}
                  />
                </Field>
              )}

              {/* Test connection */}
              <div className="mt-4 flex items-center gap-3">
                <Button
                  variant="outline"
                  className="border-hairline text-ink h-8 rounded-[6px]"
                  disabled={draft.test.status === "testing" || !draft.model}
                  onClick={() => testConnection(entry.id)}
                >
                  {draft.test.status === "testing" ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" /> Testing…
                    </>
                  ) : (
                    "Test connection"
                  )}
                </Button>
                <TestResult test={draft.test} />
              </div>
            </section>
          );
        })}
      </div>

      {/* Save bar */}
      <div className="border-hairline bg-canvas sticky bottom-0 mt-6 flex items-center justify-between gap-4 border-t py-4">
        <div className="text-[13px]">
          {error && <span className="text-destructive">{error}</span>}
          {saveMsg && !error && (
            <span className="text-body inline-flex items-center gap-1.5">
              <CheckCircle2 className="text-link size-4" /> {saveMsg}
            </span>
          )}
        </div>
        <Button
          className="bg-ink text-primary-foreground hover:bg-ink/90 h-9 rounded-[6px] px-4"
          onClick={save}
          disabled={saving}
        >
          {saving ? <Loader2 className="size-4 animate-spin" /> : null}
          Save settings
        </Button>
      </div>
    </Shell>
  );
}

const fieldClass =
  "border-hairline bg-canvas text-ink placeholder:text-faint focus:border-link/40 focus:ring-link/15 w-full rounded-[6px] border px-3 py-2 text-[13px] outline-none transition-all focus:ring-2 disabled:opacity-50";

function Shell({ children }: { children: React.ReactNode }) {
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
      <main className="mx-auto max-w-2xl px-6 py-10">{children}</main>
    </div>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-4">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-ink text-[13px] font-medium">{label}</span>
        {hint && <span className="text-[12px]">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

function KeyBadge({ state }: { state: ProviderState }) {
  if (state.keySource === "stored") {
    return <Badge className="bg-hairline-soft text-body border-transparent">Key set</Badge>;
  }
  if (state.keySource === "env") {
    return <Badge className="bg-link-soft text-link-deep border-transparent">Env key</Badge>;
  }
  return (
    <Badge className="border-hairline text-mute bg-transparent">Not configured</Badge>
  );
}

function TestResult({ test }: { test: TestState }) {
  if (test.status === "ok") {
    return (
      <span className="text-body inline-flex items-center gap-1.5 text-[13px]">
        <CheckCircle2 className="text-link size-4" /> {test.message}
      </span>
    );
  }
  if (test.status === "error") {
    return (
      <span className="text-destructive inline-flex items-center gap-1.5 text-[13px]">
        <XCircle className="size-4" /> {test.message}
      </span>
    );
  }
  return null;
}
