import { EventEmitter } from "node:events";
import type { Browser, Page } from "playwright";
import { generateSpec } from "@/lib/agent/spec";

/**
 * Playwright authoring driver (see plan.md §7).
 *
 * One live browser page per authoring session, kept alive across chat turns so
 * the agent can act step-by-step. The agent reasons over a ref-tagged snapshot
 * of interactive elements (the Playwright-MCP pattern) rather than raw pixels,
 * which yields stable, readable generated selectors.
 *
 * Every action captures a screenshot and emits a `frame` event; the SSE route
 * relays these to the right-hand browser panel.
 */

// ── Recorded steps → used to generate the final Playwright spec ──────────────

export type LocatorDescriptor =
  | { type: "role"; role: string; name: string }
  | { type: "placeholder"; value: string }
  | { type: "label"; value: string }
  | { type: "text"; value: string }
  | { type: "testid"; value: string }
  | { type: "css"; value: string };

export type RecordedStep =
  | { kind: "goto"; url: string }
  | { kind: "click"; locator: LocatorDescriptor; description: string }
  | { kind: "fill"; locator: LocatorDescriptor; value: string; description: string }
  | { kind: "select"; locator: LocatorDescriptor; value: string; description: string }
  | { kind: "expectVisible"; locator: LocatorDescriptor; description: string }
  | { kind: "expectText"; locator: LocatorDescriptor; value: string; description: string }
  | { kind: "expectUrl"; value: string; description: string };

// ── Snapshot element info ────────────────────────────────────────────────────

type ElementInfo = {
  ref: string;
  tag: string;
  type: string;
  role: string;
  name: string;
  id: string;
  placeholder: string;
  editable: boolean;
};

export type Frame = {
  sessionId: string;
  seq: number;
  url: string;
  title: string;
  /** data:image/png;base64,… */
  screenshot: string;
  caption: string;
  /** Live draft (or last-saved) Playwright spec for the Spec tab. */
  spec: string;
};

type Session = {
  id: string;
  browser: Browser | null;
  page: Page | null;
  emitter: EventEmitter;
  steps: RecordedStep[];
  refs: Map<string, ElementInfo>;
  latestFrame: Frame | null;
  seq: number;
  launching: Promise<void> | null;
  lastSpec: string | null;
  /** Origin of the first navigation — used to record portable, relative URLs. */
  baseOrigin: string | null;
};

// Persist across HMR/dev reloads.
const g = globalThis as unknown as { __e2eSessions?: Map<string, Session> };
const sessions: Map<string, Session> = (g.__e2eSessions ??= new Map());

function newSession(id: string): Session {
  const emitter = new EventEmitter();
  emitter.setMaxListeners(50);
  return {
    id,
    browser: null,
    page: null,
    emitter,
    steps: [],
    refs: new Map(),
    latestFrame: null,
    seq: 0,
    launching: null,
    lastSpec: null,
    baseOrigin: null,
  };
}

export function getSession(id: string): Session {
  let s = sessions.get(id);
  if (!s) {
    s = newSession(id);
    sessions.set(id, s);
  }
  return s;
}

async function ensurePage(s: Session): Promise<Page> {
  if (s.page && !s.page.isClosed()) return s.page;
  if (!s.launching) {
    s.launching = (async () => {
      const { chromium } = await import("playwright");
      s.browser = await chromium.launch({ headless: true });
      const context = await s.browser.newContext({
        viewport: { width: 1280, height: 800 },
      });
      s.page = await context.newPage();
    })();
  }
  await s.launching;
  s.launching = null;
  if (!s.page) throw new Error("Failed to launch browser page.");
  return s.page;
}

// ── Snapshot injection (runs in the page) ────────────────────────────────────

/* eslint-disable @typescript-eslint/no-explicit-any */
// Executed in the browser via page.evaluate — must be self-contained (no closures).
function snapshotEvaluate() {
  const isVisible = (el: any) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return (
      r.width > 0 &&
      r.height > 0 &&
      s.visibility !== "hidden" &&
      s.display !== "none" &&
      s.opacity !== "0"
    );
  };
  const roleFor = (el: any, tag: string) => {
    const explicit = el.getAttribute("role");
    if (explicit) return explicit;
    if (tag === "a") return "link";
    if (tag === "button") return "button";
    if (tag === "select") return "combobox";
    if (tag === "textarea") return "textbox";
    if (tag === "input") {
      const t = (el.getAttribute("type") || "text").toLowerCase();
      if (t === "checkbox") return "checkbox";
      if (t === "radio") return "radio";
      if (t === "submit" || t === "button") return "button";
      return "textbox";
    }
    return "";
  };
  const nameFor = (el: any) => {
    let n = el.getAttribute("aria-label") || "";
    if (!n && el.labels && el.labels[0]) n = el.labels[0].innerText || "";
    if (!n) n = el.getAttribute("placeholder") || "";
    if (!n) n = el.getAttribute("alt") || "";
    if (!n) n = (el.innerText || el.textContent || "").trim();
    if (!n) n = el.value || "";
    return (n || "").replace(/\s+/g, " ").trim().slice(0, 80);
  };
  const sel =
    "a,button,input,select,textarea,[role=button],[role=link],[role=checkbox],[role=tab],[role=menuitem],[contenteditable=true]";
  const els = Array.from(document.querySelectorAll(sel));
  let i = 0;
  const out: any[] = [];
  for (const el of els) {
    if (!isVisible(el)) continue;
    const tag = el.tagName.toLowerCase();
    const type = (el.getAttribute("type") || "").toLowerCase();
    if (tag === "input" && type === "hidden") continue;
    const ref = "e" + ++i;
    el.setAttribute("data-e2e-ref", ref);
    out.push({
      ref,
      tag,
      type,
      role: roleFor(el, tag),
      name: nameFor(el),
      id: (el as any).id || "",
      placeholder: el.getAttribute("placeholder") || "",
      editable:
        tag === "input" ||
        tag === "textarea" ||
        el.getAttribute("contenteditable") === "true",
    });
    if (i >= 150) break;
  }
  return { url: location.href, title: document.title, elements: out };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

function descriptorFor(info: ElementInfo): LocatorDescriptor {
  if (info.role && info.name) {
    return { type: "role", role: info.role, name: info.name };
  }
  if (info.placeholder) return { type: "placeholder", value: info.placeholder };
  if (info.name) return { type: "text", value: info.name };
  if (info.id) return { type: "css", value: `#${info.id}` };
  return { type: "css", value: info.tag };
}

// ── Frame capture ────────────────────────────────────────────────────────────

async function captureFrame(s: Session, caption: string): Promise<Frame> {
  const page = await ensurePage(s);
  let screenshot = "";
  try {
    const buf = await page.screenshot({ type: "png" });
    screenshot = `data:image/png;base64,${buf.toString("base64")}`;
  } catch {
    // Screenshot can fail during navigation; keep last known image.
    screenshot = s.latestFrame?.screenshot ?? "";
  }
  const frame: Frame = {
    sessionId: s.id,
    seq: ++s.seq,
    url: page.url(),
    title: await page.title().catch(() => ""),
    screenshot,
    caption,
    spec: s.steps.length
      ? generateSpec("recording…", s.steps)
      : s.lastSpec ?? "",
  };
  s.latestFrame = frame;
  s.emitter.emit("frame", frame);
  return frame;
}

// ── Public actions (called by agent tools) ───────────────────────────────────

export type ActionResult = { ok: true; message: string } | { ok: false; error: string };

export async function actNavigate(
  id: string,
  url: string
): Promise<ActionResult> {
  const s = getSession(id);
  const page = await ensurePage(s);
  const withProto = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  try {
    await page.goto(withProto, { waitUntil: "domcontentloaded", timeout: 30_000 });
    if (!s.baseOrigin) {
      try {
        s.baseOrigin = new URL(withProto).origin;
      } catch {
        /* ignore */
      }
    }
    // Record a relative path (not the ephemeral sandbox origin) so the generated
    // spec is portable and uses playwright.config baseURL in CI.
    s.steps.push({ kind: "goto", url: toRelative(withProto, s.baseOrigin) });
    await captureFrame(s, `navigated to ${withProto}`);
    return { ok: true, message: `Navigated to ${withProto}` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "navigation failed" };
  }
}

/** Strip the app origin so recorded URLs are relative (portable across envs). */
function toRelative(url: string, baseOrigin: string | null): string {
  try {
    const u = new URL(url);
    if (baseOrigin && u.origin === baseOrigin) {
      return (u.pathname + u.search) || "/";
    }
    return u.pathname + u.search || url;
  } catch {
    return url;
  }
}

export async function actSnapshot(id: string): Promise<
  ActionResult & { snapshot?: string }
> {
  const s = getSession(id);
  const page = await ensurePage(s);
  try {
    const result = (await page.evaluate(snapshotEvaluate)) as {
      url: string;
      title: string;
      elements: ElementInfo[];
    };
    s.refs = new Map(result.elements.map((el) => [el.ref, el]));
    const lines = result.elements.map((el) => {
      const label = el.name ? ` "${el.name}"` : "";
      const kind = el.editable ? "textbox" : el.role || el.tag;
      return `- ${kind}${label} [ref=${el.ref}]`;
    });
    const text =
      `Page: ${result.title || "(untitled)"}\nURL: ${result.url}\n` +
      `Interactive elements (${result.elements.length}):\n` +
      (lines.join("\n") || "(none found)");
    await captureFrame(s, "snapshot");
    return { ok: true, message: "snapshot captured", snapshot: text };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "snapshot failed" };
  }
}

function resolve(s: Session, ref: string): ElementInfo | null {
  return s.refs.get(ref) ?? null;
}

export async function actClick(id: string, ref: string): Promise<ActionResult> {
  const s = getSession(id);
  const page = await ensurePage(s);
  const info = resolve(s, ref);
  if (!info) return { ok: false, error: `Unknown ref ${ref}. Take a snapshot first.` };
  try {
    await page.locator(`[data-e2e-ref="${ref}"]`).first().click({ timeout: 10_000 });
    await page.waitForLoadState("domcontentloaded", { timeout: 10_000 }).catch(() => {});
    const desc = info.name || info.role || info.tag;
    s.steps.push({
      kind: "click",
      locator: descriptorFor(info),
      description: `click ${desc}`,
    });
    await captureFrame(s, `clicked ${desc}`);
    return { ok: true, message: `Clicked ${desc}` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "click failed" };
  }
}

export async function actFill(
  id: string,
  ref: string,
  value: string
): Promise<ActionResult> {
  const s = getSession(id);
  const page = await ensurePage(s);
  const info = resolve(s, ref);
  if (!info) return { ok: false, error: `Unknown ref ${ref}. Take a snapshot first.` };
  try {
    await page.locator(`[data-e2e-ref="${ref}"]`).first().fill(value, { timeout: 10_000 });
    const desc = info.name || info.placeholder || info.role || info.tag;
    s.steps.push({
      kind: "fill",
      locator: descriptorFor(info),
      value,
      description: `fill ${desc}`,
    });
    await captureFrame(s, `typed into ${desc}`);
    return { ok: true, message: `Filled ${desc}` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "fill failed" };
  }
}

export type AssertKind = "visible" | "text" | "url";

export async function actAssert(
  id: string,
  kind: AssertKind,
  opts: { ref?: string; value?: string }
): Promise<ActionResult> {
  const s = getSession(id);
  const page = await ensurePage(s);
  try {
    if (kind === "url") {
      const current = page.url();
      const raw = opts.value ?? "";
      const pass = current.includes(raw);

      // Make the assertion portable: reduce to a path fragment (drop origin/host).
      let expected = raw;
      try {
        if (/^https?:\/\//i.test(expected)) {
          const eu = new URL(expected);
          expected = eu.pathname + eu.search;
        }
      } catch {
        /* ignore */
      }
      if (s.baseOrigin) {
        expected = expected.split(s.baseOrigin).join("");
        expected = expected
          .split(s.baseOrigin.replace(/^https?:\/\//, ""))
          .join("");
      }
      expected = expected.trim();
      if (!expected || expected === "/") {
        try {
          expected = new URL(current).pathname;
        } catch {
          expected = "/";
        }
      }

      s.steps.push({
        kind: "expectUrl",
        value: expected,
        description: `URL contains ${expected}`,
      });
      await captureFrame(s, `assert URL contains "${expected}"`);
      return pass
        ? { ok: true, message: `URL contains "${raw}"` }
        : { ok: false, error: `URL "${current}" does not contain "${raw}"` };
    }

    if (!opts.ref) return { ok: false, error: "ref required for this assertion" };
    const info = resolve(s, opts.ref);
    if (!info) return { ok: false, error: `Unknown ref ${opts.ref}. Snapshot first.` };
    const locator = page.locator(`[data-e2e-ref="${opts.ref}"]`).first();

    if (kind === "visible") {
      const visible = await locator.isVisible();
      s.steps.push({
        kind: "expectVisible",
        locator: descriptorFor(info),
        description: `expect ${info.name || info.role} visible`,
      });
      await captureFrame(s, `assert visible: ${info.name || info.role}`);
      return visible
        ? { ok: true, message: `${info.name || info.role} is visible` }
        : { ok: false, error: `${info.name || info.role} is not visible` };
    }

    // kind === "text"
    const expected = opts.value ?? "";
    const actual = (await locator.innerText().catch(() => "")) || "";
    const pass = actual.includes(expected);
    s.steps.push({
      kind: "expectText",
      locator: descriptorFor(info),
      value: expected,
      description: `expect text "${expected}"`,
    });
    await captureFrame(s, `assert text "${expected}"`);
    return pass
      ? { ok: true, message: `Found text "${expected}"` }
      : { ok: false, error: `Expected text "${expected}" but saw "${actual.slice(0, 80)}"` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "assertion failed" };
  }
}

export function getSteps(id: string): RecordedStep[] {
  return getSession(id).steps.slice();
}

export function resetSteps(id: string): void {
  getSession(id).steps = [];
}

/** Remember the last saved spec so the Spec tab keeps showing it after reset. */
export function setLastSpec(id: string, code: string): void {
  getSession(id).lastSpec = code;
}

/** Force a screenshot frame + spec update (e.g. right after saving a spec). */
export async function captureNow(id: string, caption: string): Promise<void> {
  const s = getSession(id);
  if (!s.page || s.page.isClosed()) return;
  await captureFrame(s, caption);
}

export function getLatestFrame(id: string): Frame | null {
  return sessions.get(id)?.latestFrame ?? null;
}

export function subscribe(id: string, listener: (frame: Frame) => void): () => void {
  const s = getSession(id);
  s.emitter.on("frame", listener);
  return () => s.emitter.off("frame", listener);
}

export async function closeSession(id: string): Promise<void> {
  const s = sessions.get(id);
  if (!s) return;
  try {
    await s.browser?.close();
  } catch {
    /* ignore */
  }
  sessions.delete(id);
}
