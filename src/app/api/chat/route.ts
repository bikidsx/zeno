import {
  convertToModelMessages,
  stepCountIs,
  streamText,
  type UIMessage,
} from "ai";
import { NextResponse } from "next/server";
import { resolveModel } from "@/lib/ai/registry";
import { getActiveModelConfig } from "@/lib/config";
import { getSessionUser } from "@/lib/session-user";
import { createTools } from "@/lib/agent/tools";
import { getProject } from "@/lib/projects-db";
import { getSandboxState } from "@/lib/sandbox/orchestrator";

// Drives Playwright + spawns work → Node.js runtime, long-lived.
export const runtime = "nodejs";
export const maxDuration = 300;

const SYSTEM = (target: string) => `You are Zeno, an agent that authors end-to-end browser tests.

Your job: reproduce the user's described flow in a real browser using the tools, then save a Playwright spec.

Rules:
${
  target
    ? `- The app under test is running at ${target}. Call navigate to open ${target} FIRST, before anything else. Only navigate within this app — never to any other host (e.g. never localhost:3000 unless that IS the target).`
    : `- No target URL is configured yet. Ask the user which URL to test, or tell them to set the project's Base URL / connect a repo. Do not guess a URL.`
}
- ALWAYS call snapshot before clicking or filling — element refs (e.g. e3) come from the latest snapshot and change after navigation or DOM updates.
- Work step by step: snapshot → decide the next action → act → snapshot again to see the result.
- Fill inputs, click buttons/links, and follow the flow the user described.
- Add assertions that verify the user's intent using the assert tool (visible / text / url).
- If the flow needs a value only the human has right now (an OTP, 2FA code, CAPTCHA, or a decision), call waitForInput to ask for it, then use the returned value in a fill.
- The user may attach reference documents (requirements, user stories, test plans, API specs, or screenshots of the UI). When files are attached, read them carefully and use them as the source of truth for what to test — cover the scenarios, field names, expected messages, and acceptance criteria they describe. If a doc conflicts with the chat instruction, prefer the most specific/explicit guidance and briefly note the assumption.
- When the flow is complete and verified, call writeSpec with a concise, descriptive title. Call writeSpec exactly once at the end.
- Keep going until the spec is written. Briefly narrate what you're doing between tool calls.`;

type ChatBody = {
  messages: UIMessage[];
  sessionId?: string;
  projectId?: string;
};

export async function POST(request: Request) {
  let body: ChatBody;
  try {
    body = (await request.json()) as ChatBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const { messages, sessionId, projectId } = body;
  if (!Array.isArray(messages) || !sessionId || !projectId) {
    return NextResponse.json(
      { error: "messages, sessionId and projectId are required." },
      { status: 400 }
    );
  }

  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const modelConfig = await getActiveModelConfig(user.id);
  if (!modelConfig) {
    return NextResponse.json(
      {
        error:
          "No AI provider configured. Add an API key in Setup before authoring tests.",
      },
      { status: 400 }
    );
  }

  let model;
  try {
    model = resolveModel(modelConfig);
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Failed to resolve model." },
      { status: 400 }
    );
  }

  const project = await getProject(user.id, projectId);

  // For a repo-connected project with a ready sandbox, target its running app
  // and write specs into the repo. Otherwise use the project's base URL + FS.
  let target = project?.baseUrl ?? "";
  let specTarget: "fs" | "sandbox" = "fs";
  const testDir = project?.testDir || "tests";
  if (project?.repoConnectionId) {
    const state = await getSandboxState(user.id, projectId);
    if (state?.status === "ready" && state.appUrl) {
      target = state.appUrl;
      specTarget = "sandbox";
    }
  }

  const tools = createTools(sessionId, projectId, { specTarget, testDir });

  const result = streamText({
    model,
    system: SYSTEM(target),
    messages: await convertToModelMessages(messages),
    tools,
    stopWhen: stepCountIs(40),
  });

  return result.toUIMessageStreamResponse();
}
