# e2e — AI-Powered End-to-End Test Authoring Platform

> A self-hosted, open-source tool where you describe a user flow in plain language,
> watch an AI drive a real browser, and get a runnable Playwright spec committed to
> your project — with full git sync and one-click suite runs.

---

## 1. Vision

A split-screen workspace:

- **Left:** an AI chat panel. You describe the flow you want to test.
- **Right:** a live browser view of the target web app (loaded from a URL).

You tell the AI what to test → it drives a real browser step by step → it generates a
clean Playwright `*.spec.ts` file → it saves it under your project → you can run the whole
suite and sync everything with git.

Because it is **self-hosted and open source**, the browser runs on the host machine and
the **filesystem is the source of truth**. This keeps the tool as a thin, transparent
layer on top of a normal Playwright project — no lock-in, no proprietary format.

---

## 2. Goals / Non-Goals

### Goals
- Natural-language → executable Playwright test.
- Multi-project workspace; each project owns its own spec files.
- **Multi-model support via the AI SDK provider abstraction.** Ship with **OpenAI** and
  **Google Gemini**; users add their own API keys in a **Setup UI**.
- Live browser view during authoring (screenshot stream in v1).
- Run a single test or the **entire suite**; stream results back to the UI.
- **Git sync** (status / commit / push / pull) from within the app.
- Human-editable output: generated specs are plain Playwright TS, editable by hand or in an IDE.

### Non-Goals (v1)
- Cloud/multi-tenant SaaS hosting (self-hosted single instance for now).
- True real-time interactive remote browsing (CDP/VNC) — later upgrade.
- Non-Playwright engines (Cypress, Selenium).
- Managing secrets vaults / SSO — rely on local `.env` + local config.

---

## 3. Architecture

```
┌───────────────────────────────────────────────────────────────┐
│  Next.js app (self-hosted, single process)                     │
│  ┌───────────────┐   ┌───────────────────────────────────┐    │
│  │ Chat panel    │   │ Live browser view                 │    │
│  │ AI SDK        │   │ (screenshot stream during          │    │
│  │ useChat       │   │  authoring; trace viewer for runs) │    │
│  └──────┬────────┘   └──────────────▲────────────────────┘    │
│         │ stream (SSE)               │ frames / DOM snapshot    │
│         ▼                            │                          │
│  ┌────────────────────────────────────────────────────────┐   │
│  │ Agent layer (AI SDK ToolLoopAgent)                       │   │
│  │  provider = resolveProvider(userConfig)  ← OpenAI|Gemini │   │
│  │  tools: navigate, click, fill, assert, snapshot,         │   │
│  │         waitFor, writeSpec                                │   │
│  └──────┬───────────────────────────────────────────────────┘  │
│         │ drives                                                 │
│         ▼                                                        │
│  ┌────────────────────────────────────────────────────────┐    │
│  │ Playwright service                                       │    │
│  │  - authoring driver (one live browser per session)       │    │
│  │  - suite runner (spawns `playwright test`, JSON reporter)│    │
│  └──────┬───────────────────────────────────────────────────┘  │
│         │ reads/writes                                           │
│         ▼                                                        │
│  ┌────────────────────────────────────────────────────────┐    │
│  │ Filesystem workspace (git repo)   +   SQLite (run logs)  │    │
│  └────────────────────────────────────────────────────────┘    │
└───────────────────────────────────────────────────────────────┘
```

**Key design decision — no iframe for automation.** The right panel does *not* automate
via an `<iframe>` (blocked by same-origin policy and `X-Frame-Options`). Automation runs in
a real Playwright browser on the host; the panel renders streamed screenshots + the DOM/
accessibility snapshot the agent reasons over.

**Agent reasons over the accessibility/DOM snapshot** (the Playwright-MCP pattern), not raw
pixels — more reliable element targeting and more stable generated selectors.

---

## 4. Tech Stack

| Concern | Choice |
|---|---|
| App shell | **Next.js (App Router) + TypeScript** — frontend + API in one self-hostable process |
| Chat UI | **Vercel AI SDK** (`useChat`) + AI Elements components |
| Agent loop | AI SDK **`ToolLoopAgent`** with Playwright-backed tools |
| Model providers | `@ai-sdk/openai`, `@ai-sdk/google` (direct, user-supplied keys) |
| Browser automation | **Playwright** (authoring driver + `playwright test` runner) |
| Spec storage | **Filesystem** (`*.spec.ts` per project) |
| Run history / logs | **SQLite** (via `better-sqlite3` / Drizzle) — gitignored |
| Git integration | **`simple-git`** wrapping the real `git` binary |
| Live view | Screenshot stream over SSE (v1) → CDP live view (later) |
| Packaging | `docker compose` using the official Playwright image (browsers preinstalled) |
| Chat components | **ai-elements** (shadcn/ui registry) — `Conversation`, `Message`, `PromptInput`, tool-call displays |
| Styling / design system | **Tailwind CSS** with the **Geist** design tokens (see `design.md`) |

Package manager: **pnpm** (confirmed).

### Runtime & Deployment (important)

The app is a **single Next.js process**, but the Playwright/agent code has hard runtime
requirements:

- Must run as a **self-hosted long-lived Node server** (`next start`, or
  `output: 'standalone'` → `node server.js`). A persistent process is required to keep an
  authoring **browser session alive across chat turns**.
- All Playwright, agent, git, and suite-runner code runs in the **Node.js runtime**
  (`export const runtime = 'nodejs'` on those route handlers) — **never Edge**.
- **Not deployable to serverless/edge** (Vercel Functions, Cloudflare Workers): those can't
  keep the browser alive between calls and can't run Playwright's native binaries. This is
  fine — the product is self-hosted by design.
- Ship as a Docker image based on the **official Playwright image** (browsers preinstalled),
  or run locally via `pnpm start`.

### Design System

The UI follows **`design.md`** — Vercel's **Geist** system: near-white canvas (`#fafafa`) +
near-black ink (`#171717`), a single hero mesh gradient as the only decorative flourish,
Geist Sans (tight negative tracking on display) + Geist Mono eyebrows, hairline (`#ebebeb`)
1px-bordered white cards, and two button shapes by context — rounded **pills** for marketing
CTAs, tight **6px squares** for nav/app controls. `design.md` is the source of truth for all
colors, typography, spacing, radius, elevation, and component specs.

---

## 5. Multi-Model Provider Layer

Requirement: multiple models through the AI SDK provider abstraction; **OpenAI + Gemini**
for now; users configure keys in a **Setup UI**.

### Provider registry
A single module maps a provider id → an AI SDK model factory:

```ts
// lib/ai/registry.ts
import { createOpenAI } from '@ai-sdk/openai';
import { createGoogleGenerativeAI } from '@ai-sdk/google';

export type ProviderId = 'openai' | 'google';

export function resolveModel(cfg: ModelConfig) {
  switch (cfg.provider) {
    case 'openai': {
      const openai = createOpenAI({ apiKey: cfg.apiKey, baseURL: cfg.baseURL });
      return openai(cfg.modelId);
    }
    case 'google': {
      const google = createGoogleGenerativeAI({ apiKey: cfg.apiKey });
      return google(cfg.modelId);
    }
  }
}
```

> **Model IDs are configurable, not hardcoded.** Verify the exact strings against each
> provider's live model list at build/first-run time. Current strong candidates
> (fetched 2026-07-25):
> - **OpenAI:** `gpt-5.6`, `gpt-5.5-pro`, `gpt-5.5` (reasoning), `gpt-5.3-codex` (code-gen).
> - **Google:** `gemini-3-pro-preview` / `gemini-3.1-pro-preview` (reasoning),
>   `gemini-3-flash` / `gemini-3.6-flash` (fast/cheap).
>
> The Setup UI presents a curated dropdown per provider plus a free-text override so users
> aren't blocked when providers ship newer IDs.

### Setup UI (`/setup`)
- List supported providers (OpenAI, Google) — extensible list.
- Per provider: **API key**, optional **base URL** (for proxies/compatible endpoints),
  **default model** dropdown + override field.
- Choose the **active provider + model** used for authoring.
- "Test connection" button → makes a tiny `generateText` call to validate the key.

### Config storage
- Written to a local, gitignored file: `~/.e2e/config.json` (or workspace
  `.e2e/config.local.json`), **never committed**.
- API keys can alternatively come from env (`OPENAI_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`);
  env overrides file. Keys are masked in the UI and never returned in full to the client.
- Per-project override allowed (a project may pin a specific provider/model).

### Extensibility
Adding Anthropic/others later = add one case to `resolveModel` + one entry to the provider
list. The rest of the app is provider-agnostic.

---

## 6. Filesystem / Data Model

```
workspace/                          ← the git repo the user syncs
├── .e2e/
│   ├── config.local.json           ← keys, active model  (GITIGNORED)
│   └── workspace.json              ← project index (committed)
├── projects/
│   ├── checkout-flow/
│   │   ├── e2e.project.json   ← name, baseUrl, browser, model override
│   │   ├── playwright.config.ts
│   │   └── tests/
│   │       ├── login.spec.ts
│   │       └── add-to-cart.spec.ts
│   └── admin-panel/
│       └── ...
├── .gitignore                      ← ignores .e2e/config.local.json, runs/, node_modules
└── package.json                    ← playwright + test deps
```

- **SQLite** (`.e2e/runs.db`, gitignored) stores run history, per-step logs, screenshot
  paths, and timings.
- Screenshots/traces stored under `.e2e/runs/<runId>/` (gitignored).

**Why filesystem-first:** specs are ordinary Playwright files → git sync is just git; users
can run them in their own CI; editable in any IDE; zero lock-in.

---

## 7. Agent Design

### Tools (each backed by the Playwright authoring driver)
| Tool | Purpose |
|---|---|
| `navigate(url)` | Go to a URL / project baseUrl |
| `snapshot()` | Return accessibility/DOM tree + screenshot for the model to reason over |
| `click(ref)` | Click an element by snapshot ref → resolves to a robust selector |
| `fill(ref, text)` | Type into an input |
| `select(ref, value)` | Choose an option |
| `waitFor(condition)` | Wait for text/element/network idle |
| `assert(kind, ref, expected)` | Record an assertion (visible, text, url, value) |
| `writeSpec(name, steps)` | Emit a clean `*.spec.ts` from recorded actions/assertions |

### Authoring loop
1. User: "test login with wrong password shows an error".
2. Agent `navigate(baseUrl)` → `snapshot()`.
3. Agent decides next action → calls a tool → observes new snapshot → repeats.
4. Each successful UI action is recorded as a structured step with a stable selector.
5. Agent inserts assertions matching the user's intent.
6. Agent calls `writeSpec` → generates idiomatic Playwright TS → saved to `tests/`.
7. Right panel streams screenshots throughout; chat narrates each step.

### Selector strategy
Prefer role/label/test-id selectors from the accessibility tree; fall back to text; avoid
brittle nth-child/xpath. Generated specs use Playwright's recommended locators
(`getByRole`, `getByLabel`, `getByTestId`).

---

## 8. Suite Run Mode
- "Run all" / "Run test" → spawn `playwright test [file]` in the project dir with the
  **JSON reporter**.
- Parse the JSON stream → per-test pass/fail, duration, error, trace path.
- Stream results to the UI live; store in SQLite.
- Link to Playwright **trace viewer** / attach screenshots on failure.
- Support headed/headless toggle and browser choice (chromium/firefox/webkit).

---

## 9. Git Sync (via `simple-git`)
UI panel showing repo status:
- **Status:** changed/new spec files.
- **Commit:** message box → `git add` selected + `git commit`.
- **Push / Pull:** with the configured remote/branch.
- **Init / clone:** if the workspace isn't a repo yet.
- Sensible auto-generated commit messages (e.g. "Add login.spec.ts via e2e") that the
  user can edit.
- **Never** stages `.e2e/config.local.json` or the `runs/` dir (enforced via `.gitignore`
  + an explicit exclusion guard).

---

## 10. Live Browser View
- **v1:** Playwright captures screenshots after each action; streamed to the client over SSE
  and rendered in the right panel with a step timeline.
- **Later:** CDP screencast or a VNC-backed live view for true real-time interaction.
- Show the current URL, the highlighted target element, and step captions.

---

## 11. Security Considerations
- The app **executes browser automation and spawns `playwright test` (arbitrary TS)** on the
  host → it runs with the host user's privileges. Acceptable for self-hosting; **document
  prominently** in the README.
- **No shell passthrough** from chat → the agent can only call the defined Playwright tools,
  not run arbitrary host commands.
- API keys: stored locally, gitignored, masked in UI, never sent to the client in full.
- Each project executes within its own working directory.
- If a shared/hosted deployment is ever offered: run each project's execution in an isolated
  container. (Out of scope for v1 but noted.)
- The app binds to `localhost` by default; exposing it to a network requires explicit config
  and (recommended) an auth layer.

---

## 12. Milestones

**M0 — Scaffold**
- Next.js + TS + pnpm; Tailwind; base split-screen layout (chat left / browser-view right).
- Playwright installed; SQLite wired.

**M1 — Setup UI + provider layer**
- `resolveModel` registry (OpenAI + Google).
- `/setup` page: keys, base URL, model dropdown+override, active model, "test connection".
- Config persistence (gitignored) + env fallback.

**M2 — Projects**
- Create/list/open projects; scaffold project dir + `playwright.config.ts` + `tests/`.
- Project settings (baseUrl, browser, model override).

**M3 — Authoring agent (core)**
- `ToolLoopAgent` + Playwright authoring driver + all tools.
- Screenshot streaming to right panel; chat narration.
- `writeSpec` → generate + save idiomatic Playwright spec.

**M4 — Suite runner**
- Run single/all tests via `playwright test` + JSON reporter parsing.
- Live results, history in SQLite, failure traces/screenshots.

**M5 — Git sync**
- `simple-git` panel: status/commit/push/pull/init.

**M6 — Packaging & docs**
- `docker compose` with official Playwright image; `.env.example`; README with the security note;
  quickstart.

**Later**
- CDP/VNC live interactive view.
- More providers (Anthropic, etc.).
- Test editing UI, flaky-test detection, scheduling/CI hooks.

---

## 13. Open Questions
1. Package manager: **pnpm** (confirmed).
2. One git repo per workspace, or per project? (Plan assumes **one workspace repo**; easy to
   switch to per-project.)
3. Default active model out of the box (e.g. `gemini-3-flash` for cost, `gpt-5.6` for quality)?
4. Auth for the local app — needed for v1, or trust `localhost`?
5. Should generated specs use a Page Object Model, or flat spec files? (Plan assumes **flat**
   for v1 simplicity.)
