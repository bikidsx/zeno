<div align="center">

# Zeno

**Describe a flow in plain language. Watch an AI drive a real browser. Get a runnable Playwright spec.**

Zeno is a self-hosted, open-source AI agent that authors end-to-end browser tests for you —
then commits them straight into your repo as ordinary, reviewable Playwright files.

[Quickstart](#-quickstart-docker-compose) ·
[How it works](#-how-it-works) ·
[Dev mode](#-development) ·
[Architecture](#-architecture) ·
[Security](#-security)

`AI agent` · `Playwright` · `Next.js 16` · `bring-your-own-model` · `AGPL-3.0`

</div>

> [!WARNING]
> **Zeno is in active development — expect bugs, rough edges, and breaking changes.**
> APIs, schema, and the agent loop are still evolving, and the live agent needs a
> model key to exercise end-to-end. Not yet hardened for production or untrusted
> networks. Please [report issues](../../issues) — feedback is hugely welcome.

---

## Why Zeno

Writing end-to-end tests is tedious, and keeping them alive as the UI shifts is worse — so
most teams under-invest in them. Zeno turns a sentence into a working test:

> *"Test that logging in with a wrong password shows an error."*

The agent opens your app in a real browser, clicks and types its way through the flow,
verifies the outcome, and writes a clean Playwright spec using resilient role-based locators.
Attach a requirements doc or a screenshot and it'll follow that instead.

**What makes it different**

- 🧠 **Real browser, real actions.** The agent snapshots the page, decides, acts, and re-checks — not a brittle one-shot script.
- 📄 **Your repo is the source of truth.** Specs are plain `*.spec.ts` files committed to a branch — portable, reviewable, CI-runnable. Nothing locked in a database.
- 🔑 **Bring your own model.** OpenAI or Google Gemini via your own API key. No middleman, no per-seat pricing.
- 📎 **Docs as context.** Drop a PDF, image, or spec into the chat and the agent tests against *your* acceptance criteria.
- 🙋 **Human-in-the-loop.** It pauses and asks you for OTPs, 2FA codes, or decisions instead of guessing.
- 🏠 **Self-hosted & open source.** Runs entirely on your own infrastructure under AGPL-3.0.

---

## 🚀 Quickstart (Docker Compose)

Everything — the app, Postgres, and object storage — comes up with one command.

**Prerequisites:** Docker + Docker Compose. That's it.

```bash
# 1. Clone
git clone https://github.com/bikidsx/zeno.git
cd zeno

# 2. Configure
cp .env.example .env
# Generate the two required secrets and paste them into .env:
openssl rand -base64 32   # → BETTER_AUTH_SECRET
openssl rand -base64 32   # → E2E_ENCRYPTION_KEY

# 3. Launch (builds the app, runs migrations, starts everything)
docker compose up -d --build
```

Open **http://localhost:3000**, create an account, and start authoring.

> Add your OpenAI or Gemini API key under **Setup** in the app, point a project at any URL,
> and describe your first flow. First spec in a couple of minutes.

**Handy commands**

```bash
bun run compose:up      # up -d --build
bun run compose:logs    # tail the app logs
bun run compose:down    # stop everything
```

### Optional: repo-connected sandbox mode

To let the agent clone a GitHub repo, run its dev server in an isolated container, and author
tests against it, build the sandbox image once:

```bash
docker compose --profile build build sandbox-image
```

Then connect a repo from the **New project** flow. This requires GitHub OAuth
(`GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` in `.env`) and Docker socket access — see
[Security](#-security).

---

## ✨ How it works

```
You: "Add a product to the cart and verify the count updates."
        │
        ▼
   ┌─────────────────────────────────────────────────────────┐
   │  Zeno agent (streamed tool loop)                         │
   │   navigate → snapshot → click → fill → assert → writeSpec │
   └─────────────────────────────────────────────────────────┘
        │                                   │
        ▼                                   ▼
  Live browser preview              tests/add-to-cart.spec.ts
  (screenshots + URL bar)           committed to your branch
```

1. **You describe** a flow in the chat (optionally attaching specs/screenshots).
2. **The agent drives** a real Chromium: it snapshots the page for fresh element refs, then clicks, types, and asserts step by step — streaming screenshots to the live preview.
3. **It writes** an idiomatic Playwright spec with `getByRole` / `getByText` locators.
4. **You commit** it to a branch and push — or run the whole suite from the nav bar.

---

## 🛠 Development

Run the app on your machine with hot-reload, backed by Dockerized Postgres + MinIO.

```bash
# Dependencies (bun is the package manager & runtime)
bun install

# Bring up just the datastores
docker compose up -d db minio

# Configure env (host mode uses 127.0.0.1 for DB/S3 — the defaults in .env.example)
cp .env.example .env
#   set BETTER_AUTH_SECRET and E2E_ENCRYPTION_KEY

# Apply migrations, then start the dev server
bun run db:setup
bun run dev
```

Zeno runs at **http://localhost:3000**.

**Stack:** Next.js 16 (App Router, Turbopack) · React 19 · Tailwind v4 · TypeScript ·
Vercel AI SDK (`ai` v7) · ai-elements · Better Auth · Drizzle + Postgres · Playwright 1.62 · bun.

---

## 🧱 Architecture

```
┌──────────────────────────────────────────────────────────────────┐
│ Next.js app  (auth · orchestration · streaming UI)                 │
│   Better Auth (email/password + GitHub OAuth)   All data by userId │
└──────────┬───────────────────────────────┬────────────────────────┘
           │ SQL (Drizzle)                  │ Docker API (dockerode)
           ▼                                ▼
   ┌──────────────────┐        ┌────────────────────────────────────┐
   │ Postgres         │        │ Per-project sandbox container        │
   │  projects, runs, │        │  git clone → install → dev server    │
   │  connections,    │        │  Playwright drives the app           │
   │  keys, sandboxes │        │  branch · commit · push              │
   └──────────────────┘        └────────────────────────────────────┘
           │ artifacts (traces/video)  ▲
           ▼                           │
   ┌──────────────────┐                │
   │ MinIO / S3        │◀───────────────┘
   └──────────────────┘
```

- **URL-target projects** author against any reachable URL using the app's own Playwright.
- **Repo-connected projects** spin up an isolated sandbox that runs *your* code; arbitrary repo code executes only inside the sandbox, never on the app host.
- **Durability = git.** Specs live on a branch you push. Postgres holds metadata; MinIO holds large run artifacts.

---

## 🔐 Security

Zeno is designed for **self-hosting on infrastructure you trust**. Please read before exposing it:

- **Authentication is required** for the app and all API routes (Better Auth). Every query is scoped by `userId`.
- **Secrets are encrypted at rest** — provider API keys and GitHub tokens are sealed with `E2E_ENCRYPTION_KEY` (never logged, never returned raw).
- **The app can control the host Docker daemon.** The `app` service mounts `/var/run/docker.sock` so it can orchestrate sandbox containers. This is powerful — only run Zeno where you trust operators and code. To disable the repo-sandbox feature entirely, comment out the socket mount in `docker-compose.yml`; URL-target authoring still works.
- **User repo code runs only inside ephemeral sandboxes** with CPU/memory/pid limits — never on the app host.
- Generate strong, unique values for `BETTER_AUTH_SECRET` and `E2E_ENCRYPTION_KEY` (`openssl rand -base64 32`).

Found a vulnerability? Please open a private security advisory rather than a public issue.

---

## 🗺 Status

**Actively developed and not yet stable — expect bugs and breaking changes.** The core
authoring loop, live browser streaming, spec generation, suite runner, auth, GitHub
connection, and Docker sandbox are in place, but the pieces are still moving and edge cases
are being worked out. The live agent loop requires a model key (Gemini/OpenAI) to exercise
end-to-end. Treat it as pre-release: try it, self-host it, hack on it — just don't point it
at anything precious yet. Bug reports and PRs are very welcome.

---

## 📄 License

Zeno is licensed under the **GNU Affero General Public License v3.0 or later** (AGPL-3.0-or-later).

In short: you're free to use, study, modify, and self-host Zeno. If you run a **modified**
version as a network service, you must make your modified source available to its users. See
[`LICENSE`](./LICENSE) for the full text.

© Zeno contributors.
