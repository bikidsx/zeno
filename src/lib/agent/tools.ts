import { tool } from "ai";
import { z } from "zod";
import {
  actAssert,
  actClick,
  actFill,
  actNavigate,
  actSnapshot,
  captureNow,
  getSteps,
  resetSteps,
  setLastSpec,
} from "@/lib/browser/session";
import { generateSpec } from "@/lib/agent/spec";
import { writeSpecFile } from "@/lib/projects";

/**
 * Agent tools bound to a specific authoring session + project (see plan.md §7).
 * Each browser tool drives the live page and records a step; `writeSpec` compiles
 * the recorded steps into a Playwright file saved under the project.
 */
export function createTools(sessionId: string, projectId: string) {
  return {
    navigate: tool({
      description:
        "Navigate the browser to a URL. Call this first to open the app under test.",
      inputSchema: z.object({
        url: z.string().describe("Absolute or bare URL, e.g. 'example.com'."),
      }),
      execute: async ({ url }) => actNavigate(sessionId, url),
    }),

    snapshot: tool({
      description:
        "Capture the current page: a list of visible interactive elements, each with a [ref=eN]. ALWAYS snapshot before clicking or filling so you have fresh refs. Refs change after navigation or DOM updates.",
      inputSchema: z.object({}),
      execute: async () => {
        const res = await actSnapshot(sessionId);
        return res.ok
          ? { ok: true, snapshot: res.snapshot }
          : { ok: false, error: res.error };
      },
    }),

    click: tool({
      description:
        "Click an element by its ref from the latest snapshot (e.g. 'e3').",
      inputSchema: z.object({
        ref: z.string().describe("Element ref from the latest snapshot."),
      }),
      execute: async ({ ref }) => actClick(sessionId, ref),
    }),

    fill: tool({
      description:
        "Type text into an input/textarea identified by its ref from the latest snapshot.",
      inputSchema: z.object({
        ref: z.string().describe("Element ref from the latest snapshot."),
        text: z.string().describe("Text to type."),
      }),
      execute: async ({ ref, text }) => actFill(sessionId, ref, text),
    }),

    assert: tool({
      description:
        "Record and check an assertion. kind='visible' or 'text' need a ref; kind='url' needs value (a substring the URL must contain). kind='text' also needs value (expected text).",
      inputSchema: z.object({
        kind: z.enum(["visible", "text", "url"]),
        ref: z.string().optional().describe("Required for kind 'visible' and 'text'."),
        value: z
          .string()
          .optional()
          .describe("Expected text (kind 'text') or URL substring (kind 'url')."),
      }),
      execute: async ({ kind, ref, value }) =>
        actAssert(sessionId, kind, { ref, value }),
    }),

    waitForInput: tool({
      description:
        "Pause and ask the human for a value that only they can provide right now — e.g. a one-time passcode (OTP), 2FA code, CAPTCHA answer, or a decision. The value the human enters is returned to you; use it in a following fill or action. Use this instead of guessing secret/one-time values.",
      inputSchema: z.object({
        prompt: z
          .string()
          .describe("What to ask the user for, e.g. 'Enter the OTP sent to your phone'."),
        secret: z
          .boolean()
          .optional()
          .describe("True if the value is sensitive and should be masked in the UI."),
      }),
      // No execute → handled by the human in the loop (client provides the value).
    }),

    writeSpec: tool({
      description:
        "Compile everything done so far into a Playwright spec file and save it to the project. Call this once the flow is complete and assertions are in place. Provide a concise test title.",
      inputSchema: z.object({
        title: z
          .string()
          .describe("Human-readable test title, e.g. 'login with wrong password shows error'."),
      }),
      execute: async ({ title }) => {
        const steps = getSteps(sessionId);
        if (steps.length === 0) {
          return {
            ok: false,
            error: "No steps recorded yet. Drive the flow before writing a spec.",
          };
        }
        const code = generateSpec(title, steps);
        const { fileName, path } = await writeSpecFile(projectId, title, code);
        setLastSpec(sessionId, code);
        resetSteps(sessionId);
        await captureNow(sessionId, `saved ${fileName}`);
        return { ok: true, fileName, path, code, stepCount: steps.length };
      },
    }),
  };
}

export type AgentTools = ReturnType<typeof createTools>;
