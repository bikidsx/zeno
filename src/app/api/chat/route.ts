import {
  convertToModelMessages,
  stepCountIs,
  streamText,
  type UIMessage,
} from "ai";
import { NextResponse } from "next/server";
import { resolveModel } from "@/lib/ai/registry";
import { getActiveModelConfig } from "@/lib/config";
import { createTools } from "@/lib/agent/tools";
import { getProject } from "@/lib/projects";

// Drives Playwright + spawns work → Node.js runtime, long-lived.
export const runtime = "nodejs";
export const maxDuration = 300;

const SYSTEM = (baseUrl: string) => `You are e2e, an agent that authors end-to-end browser tests.

Your job: reproduce the user's described flow in a real browser using the tools, then save a Playwright spec.

Rules:
- If the app URL is known, navigate there first.${baseUrl ? ` The project's base URL is ${baseUrl}.` : ""}
- ALWAYS call snapshot before clicking or filling — element refs (e.g. e3) come from the latest snapshot and change after navigation or DOM updates.
- Work step by step: snapshot → decide the next action → act → snapshot again to see the result.
- Fill inputs, click buttons/links, and follow the flow the user described.
- Add assertions that verify the user's intent using the assert tool (visible / text / url).
- If the flow needs a value only the human has right now (an OTP, 2FA code, CAPTCHA, or a decision), call waitForInput to ask for it, then use the returned value in a fill.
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

  const modelConfig = await getActiveModelConfig();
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

  const project = await getProject(projectId);
  const tools = createTools(sessionId, projectId);

  const result = streamText({
    model,
    system: SYSTEM(project?.baseUrl ?? ""),
    messages: await convertToModelMessages(messages),
    tools,
    stopWhen: stepCountIs(40),
  });

  return result.toUIMessageStreamResponse();
}
