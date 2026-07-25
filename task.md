# e2e — Build Log (task.md)

Progress log for the **e2e** self-hosted, open-source AI E2E test authoring platform.
See `plan.md` for the full design and `design.md` for the Geist design system.

**Stack:** Next.js 16 (App Router, Turbopack) · React 19 · Tailwind v4 · TypeScript ·
Vercel AI SDK (`ai` v7, `@ai-sdk/react`, `@ai-sdk/openai`, `@ai-sdk/google`) ·
ai-elements (shadcn/base-ui) · Playwright 1.62 · **bun** (package manager & runtime).

---

## Status by milestone

| Milestone | Scope | State |
|---|---|---|
| M0 | Scaffold + split-screen shell + Geist design system | ✅ Done |
| M1 | Setup UI + multi-model provider layer (OpenAI + Gemini) | ✅ Done |
| M2 | Filesystem projects + project switcher / new project | ✅ Done |
| M3 | Playwright agent, live browser streaming, spec generation | ✅ Done |
| M4 | Suite runner (run all specs, parsed results) | ✅ Done |
| M5 | Git sync | ⏳ Not started |
| M6 | Packaging & docs (Docker, README) | ⏳ Not started |

> Note: the live LLM agent loop is wired and builds, but has only been verified
> LLM-independently (the browser/spec/run machinery). Running the agent needs a
> user-provided model key (Gemini/OpenAI) in Setup.

---

## M0 — Scaffold & shell
- `create-next-app` (TS, App Router, Tailwind v4, src dir) via bun.
- shadcn/ui + ai-elements installed (`conversation`, `message`, `prompt-input`,
  `tool`, `code-block`, `task`).
- **Geist design system** in `src/app/globals.css`: shadcn token contract mapped to
  Geist palette (ink `#171717`, canvas `#fafafa`, hairline `#ebebeb`), Geist-named
  utilities (`bg-canvas`, `text-ink`, `border-hairline`), `.eyebrow` mono label,
  `.mesh-gradient`, radius scale. Geist Sans/Mono via `next/font`.
- Split-screen shell: `TopNav` + `ChatPanel` (left) + `BrowserView` (right).
- **Switched pnpm → bun** — pnpm 11 hard-failed on ignored native build scripts,
  which blocked shadcn/ai-elements from writing files.
- Patched base-ui/radix type mismatches in generated `ai-elements/prompt-input.tsx`.

## M1 — Setup UI + provider layer
- `src/lib/ai/registry.ts` — `ProviderId`, `PROVIDER_CATALOG` (OpenAI + Gemini with
  curated model lists + defaults), `resolveModel(cfg)`.
- `src/lib/config.ts` — zod schema; read/write `.e2e/config.local.json` (mode 600,
  gitignored); env-key fallback (`OPENAI_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`);
  key masking; client-safe view (no raw keys); active-model resolution.
- `POST/GET /api/config`, `POST /api/config/test` (validates a key via a tiny
  `generateText`).
- `/setup` page — per-provider key + base URL + model (curated + custom), active
  provider selection, test connection, save.

## M2 — Projects
- `src/lib/projects.ts` — filesystem projects under `projects/<id>/`
  (`e2e.project.json`, `playwright.config.ts`, `tests/`); create/list/get/update;
  spec list/read/write/delete; `ensureDefaultProject`.
- **Standalone project template** on create: `package.json` (test scripts +
  `@playwright/test`), `tsconfig.json`, `README.md`, `.gitignore`, portable
  `playwright.config.ts` (list + html reporters) — each project is a real,
  git-syncable Playwright repo.
- `GET/POST /api/projects` (list/create), `GET /api/projects/[id]` (meta + specs).
- **Project switcher** in the nav: dropdown of projects + **New project** dialog;
  switches via `?project=<id>`.

## M3 — Authoring agent + live browser
- `src/lib/browser/session.ts` — Playwright `SessionManager` singleton: one live
  Chromium page per session (kept alive across turns); ref-based DOM snapshot
  (injects `data-e2e-ref`); records actions with robust locators
  (getByRole/placeholder/text); emits screenshot **frames** (+ live spec draft) via
  EventEmitter. Actions: navigate, snapshot, click, fill, assert (visible/text/url).
- `src/lib/agent/spec.ts` — generates idiomatic Playwright specs from recorded steps.
- `src/lib/agent/tools.ts` — AI SDK tools bound to session+project: `navigate`,
  `snapshot`, `click`, `fill`, `assert`, `writeSpec`, and `waitForInput` (HITL).
- `POST /api/chat` — loads configured model, runs `streamText` agent loop with tools
  (`stopWhen: stepCountIs(40)`), streams UI messages (Node runtime).
- `GET /api/session/[id]/events` — SSE stream of browser frames.
- `POST /api/session/[id]/navigate` — opens a URL in the agent's real browser
  (replaced the pointless display-only iframe).
- `ChatPanel` — `useChat` transport → `/api/chat` (sends sessionId + projectId);
  renders text + tool-call parts; **Stop** button (`stop()`); **human-in-the-loop**
  `waitForInput` UI for OTP/2FA/decisions (`addToolResult` + auto-resend via
  `sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls`).
- `BrowserView` — **Browser / Spec tabs**. Browser: live screenshots + URL bar that
  drives the agent session + caption + Live badge. Spec: **file list** (all
  `*.spec.ts` + live "Draft (recording…)") with **delete** (trash) per file, and the
  selected spec in a **syntax-highlighted CodeBlock** (filename header + copy).
- `AuthoringWorkspace` — owns the sessionId, subscribes to SSE frames, wires panels.

## M4 — Suite runner
- `POST /api/projects/[id]/run` — spawns Playwright (`--reporter=json`) in the project
  dir, parses results into a summary (pass/fail counts + per-test status + errors).
- `RunSuiteButton` — nav dialog listing specs + running the suite + showing results.

## Spec management (added)
- `GET /api/projects/[id]/spec?file=` — spec source.
- `DELETE /api/projects/[id]/spec?file=` — delete a spec (path-guarded, `.spec.ts` only).

---

## Verification done
- `bun run build` passes (TypeScript + all routes).
- LLM-independent smoke: session drove a real browser (navigate → snapshot → assert),
  generated a role-based-locator spec, wrote it, and the generated spec **ran and
  passed** via Playwright.
- Config API: save masks key, writes mode-600 file, gitignored; test-connection
  surfaces provider auth errors.
- Projects/specs API: create, list, get content, delete — all verified at runtime.
- Session navigate + live spec draft in frames — verified.

## Known notes / TODO
- **No auth** on the app / APIs — intended for `localhost` self-hosting; document
  before exposing on a network (flag for M6).
- Agent executes browser automation + spawns `playwright test` (arbitrary TS) with
  host privileges — acceptable for self-host; isolate in a container if shared.
- Live agent loop needs a user model key to exercise end-to-end.
- shadcn defaults to **base-ui** (not radix); ai-elements adds may need small type
  patches (`nativeButton`, group context, event types).
- **Next milestones:** M5 Git sync (`simple-git` panel), M6 packaging (Docker with
  official Playwright image + README + security note).

---

# PHASE 2 — Platform (multi-tenant, DB, auth, GitHub, sandbox)

Level-up from a single-user local filesystem tool to a **multi-tenant, authenticated,
GitHub-connected, Docker-sandboxed** platform. Users sign up, connect GitHub, attach a
real repo, run that project inside an isolated sandbox, author/overwrite E2E specs
against it, switch/create branches, and commit + push.

## Target architecture

```
┌──────────────────────────────────────────────────────────────────┐
│ Next.js app (auth + orchestration)                                 │
│  • Better Auth (email/password + GitHub OAuth)                     │
│  • All data scoped by userId — Postgres via Drizzle                │
│  • Orchestrates sandboxes; proxies live browser + logs to the UI   │
└───────────┬───────────────────────────────┬──────────────────────┘
            │ SQL                            │ Docker API (dockerode)
            ▼                                ▼
   ┌──────────────────┐        ┌────────────────────────────────────┐
   │ Postgres (Docker)│        │ Per-session Sandbox container       │
   │  users, sessions,│        │  • git clone <repo> (user token)    │
   │  accounts,       │        │  • install deps, run dev server     │
   │  projects, repos,│        │  • Playwright drives the app         │
   │  runs, keys      │        │  • generate/overwrite spec files     │
   └──────────────────┘        │  • branch / commit / push            │
                               │  isolated network, CPU/mem caps,     │
                               │  ephemeral, auto-teardown            │
                               └────────────────────────────────────┘
```

**Key decisions (proposed — confirm before building):**
- **ORM:** Drizzle + `pg` (Postgres). Better Auth uses the Drizzle adapter so app
  tables and auth tables share one migration flow.
- **Auth:** Better Auth — email/password + **GitHub OAuth** (the GitHub login doubles
  as the repo connection; request `repo` scope for private repos).
- **Sandbox:** Docker container per authoring session via **dockerode**. Playwright
  runs **inside** the sandbox (isolation); the app talks to a small in-container agent
  over WebSocket/stdio and relays screenshots/logs to the browser panel.
- **Secrets:** provider API keys + GitHub tokens **encrypted at rest** (libsodium/KMS),
  moved out of the filesystem into Postgres, scoped per user.
- **Migration:** the current local `projects/` + `.e2e/config.local.json` become
  DB-backed and sandbox-backed; keep a local-dev fallback behind a flag.

---

## M7 — Infrastructure: Postgres + Docker + Drizzle
- [ ] `docker-compose.yml`: `db` service (postgres:17), named volume, healthcheck,
      isolated network, `.env`-driven creds; document `docker compose up -d db`.
- [ ] Add deps: `drizzle-orm`, `pg`, `drizzle-kit`, `@types/pg`.
- [ ] `src/db/client.ts` — `pg.Pool` + Drizzle instance from `DATABASE_URL`.
- [ ] `drizzle.config.ts` + `src/db/schema/` (app tables).
- [ ] App tables (all scoped by `userId`): `projects`, `github_connections`
      (repo full_name, default branch, installation), `runs` (history + results),
      `provider_keys` (encrypted model provider keys), `sandboxes` (state).
- [ ] Migration scripts (`db:generate`, `db:migrate`, `db:push`) wired to bun.
- [ ] Encryption helper for secrets at rest (libsodium sealed box / KMS).

## M8 — Better Auth (accounts)
- [ ] Install `better-auth`; `src/lib/auth.ts` — Drizzle adapter (`provider: "pg"`),
      `emailAndPassword`, `socialProviders.github`, `nextCookies()` plugin,
      `session`, `rateLimit`, `advanced.useSecureCookies` (prod), `trustedOrigins`.
- [ ] `src/lib/auth-client.ts` — `better-auth/react` (`signIn/signUp/signOut/useSession`).
- [ ] Route handler `src/app/api/auth/[...all]/route.ts` — `toNextJsHandler(auth)`.
- [ ] Env: `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `DATABASE_URL`,
      `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`.
- [ ] `@better-auth/cli generate` → auth schema into Drizzle; migrate.
- [ ] Auth pages (Geist-styled): `/sign-in`, `/sign-up`, account/session menu in nav.
- [ ] `middleware.ts` / server checks — protect app + all `/api/*`; redirect to `/sign-in`.
- [ ] **Migrate Setup**: provider keys move to per-user `provider_keys` (encrypted);
      `/setup` + `/api/config` read/write the signed-in user's keys (drop filesystem config).
- [ ] Security checklist: secure cookies, trustedOrigins, rate limits, no CSRF disable.

## M9 — GitHub connection
- [ ] GitHub OAuth via Better Auth (`repo` scope); store access token encrypted.
- [ ] `/api/github/repos` — list the user's repos (GitHub REST via stored token).
- [ ] "Connect GitHub" UI + repo picker; attach a repo to a project
      (store full_name, default branch) in `github_connections`.
- [ ] Token validation/refresh + revoke handling; scope-upgrade prompt for private repos.

## M10 — Docker sandbox runtime
- [ ] Sandbox image `Dockerfile.sandbox`: node/bun + git + Playwright browsers
      (base on official Playwright image).
- [ ] `src/lib/sandbox/manager.ts` (dockerode): create/start/stop per-session
      containers; CPU/mem limits; isolated network; ephemeral volume; TTL auto-teardown.
- [ ] In-container **agent** (WebSocket/stdio protocol): clone repo (user token),
      checkout branch, `install`, start dev server, detect app URL/port, run Playwright,
      stream logs + screenshots.
- [ ] Port the browser `SessionManager` + tools to run **inside** the sandbox; app
      relays frames to the existing SSE/browser panel.
- [ ] Suite runner executes `playwright test` **in the sandbox** against the running app.
- [ ] Hardening: no host secret mounts, capped resources, egress policy, timeouts,
      guaranteed teardown, per-user isolation.

## M11 — Real project workflow (branches · specs · commit · push)
- [ ] Detect/config the repo's test directory (where specs live) + how to start the app.
- [ ] Branch ops in the sandbox repo: list / create / switch (UI branch switcher).
- [ ] Author against the **running real app**; write/overwrite `*.spec.ts` in the repo
      working tree.
- [ ] Diff/preview of spec changes before committing.
- [ ] Commit (message) + push to GitHub via token; optional **open PR** (gh/REST).
- [ ] Run the suite on a branch; show results tied to branch/commit.

## M12 — Multi-tenant isolation & hardening
- [ ] Enforce `userId` scoping on every query/route (ownership checks); no cross-tenant reads.
- [ ] Per-user sandbox isolation + quotas (max concurrent, runtime caps) + cleanup jobs.
- [ ] Encrypt all secrets at rest; never log tokens/keys; redact in responses.
- [ ] Rate limiting + audit log of sensitive actions (repo connect, push, key change).
- [ ] Observability: sandbox lifecycle metrics, run history retention policy.

---

## Cross-cutting notes / risks
- **Security is the headline risk:** we execute arbitrary user repo code + git push on
  their behalf. Everything runs in the isolated sandbox; the app never runs user code.
- **State migration:** existing filesystem projects/config need a one-time migration or
  a clear "local mode vs cloud mode" split.
- **Cost/perf:** containers per session are heavy — add warm-pool / idle-teardown.
- **Networking:** exposing the sandbox dev server to Playwright-in-sandbox is internal
  (localhost in container); the app only needs the screenshot/log stream, not the port.
- **Open questions to confirm:** Drizzle vs Prisma; dockerode vs docker CLI; single-repo
  vs multi-repo per project; PR-based flow vs direct push; self-host Docker socket access
  model (the app needs Docker access — document the security implication).

> Suggested build order: **M7 → M8** (foundation: DB + auth) before anything else, then
> **M9 → M10 → M11**, with **M12** hardening folded in throughout.
