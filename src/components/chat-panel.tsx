"use client";

import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
} from "@/components/ai-elements/conversation";
import {
  Message,
  MessageContent,
  MessageResponse,
} from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputBody,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
  type PromptInputMessage,
} from "@/components/ai-elements/prompt-input";
import {
  Tool,
  ToolContent,
  ToolHeader,
  ToolInput,
  ToolOutput,
} from "@/components/ai-elements/tool";
import { Button } from "@/components/ui/button";
import { useChat } from "@ai-sdk/react";
import {
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithToolCalls,
  type ToolUIPart,
} from "ai";
import { AlertTriangle, KeyRound, Sparkles } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

const SUGGESTIONS = [
  "Test logging in with a wrong password shows an error",
  "Add a product to the cart and verify the count updates",
  "Submit the contact form and check the success toast",
];

export function ChatPanel({
  sessionId,
  projectId,
}: {
  sessionId: string;
  projectId: string;
}) {
  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        body: { sessionId, projectId },
      }),
    [sessionId, projectId]
  );

  const { messages, sendMessage, status, error, stop, addToolResult } = useChat({
    transport,
    // Auto-resume the agent once the human provides a tool result (e.g. OTP).
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
  });

  const busy = status === "submitted" || status === "streaming";

  function submit(message: PromptInputMessage) {
    const text = message.text?.trim();
    if (!text) return;
    sendMessage({ text });
  }

  return (
    <div className="border-hairline bg-canvas flex w-[440px] shrink-0 flex-col border-r">
      <div className="border-hairline flex items-center justify-between border-b px-5 py-3">
        <p className="eyebrow">Author</p>
        {busy && <span className="text-mute text-[12px]">working…</span>}
      </div>

      <Conversation className="min-h-0 flex-1">
        <ConversationContent className="gap-4 px-5 py-5">
          {messages.length === 0 ? (
            <ConversationEmptyState className="h-full">
              <div className="text-mute mb-1">
                <Sparkles className="size-5" />
              </div>
              <h3 className="text-ink text-sm font-medium">
                Describe a flow to test
              </h3>
              <p className="text-body max-w-xs text-sm leading-6">
                Tell the agent what to verify. It drives the browser on the right
                and writes a Playwright spec to your project.
              </p>
              <div className="mt-4 flex w-full max-w-sm flex-col gap-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => sendMessage({ text: s })}
                    className="border-hairline bg-canvas-elevated text-body hover:border-mute/40 hover:text-ink rounded-[8px] border px-3 py-2 text-left text-[13px] leading-5 transition-colors"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </ConversationEmptyState>
          ) : (
            messages.map((message) => (
              <Message from={message.role} key={message.id}>
                <MessageContent>
                  {message.parts.map((part, i) => {
                    if (part.type === "text") {
                      return (
                        <MessageResponse key={`${message.id}-t${i}`}>
                          {part.text}
                        </MessageResponse>
                      );
                    }
                    // Human-in-the-loop: waitForInput (OTP, 2FA, decisions).
                    if (part.type === "tool-waitForInput") {
                      const tp = part as ToolUIPart;
                      return (
                        <WaitForInput
                          key={`${message.id}-wfi${i}`}
                          part={tp}
                          onSubmit={(value) =>
                            addToolResult({
                              tool: "waitForInput",
                              toolCallId: tp.toolCallId,
                              output: value,
                            })
                          }
                        />
                      );
                    }
                    if (part.type.startsWith("tool-")) {
                      const tp = part as ToolUIPart;
                      return (
                        <Tool key={`${message.id}-tool${i}`}>
                          <ToolHeader type={tp.type} state={tp.state} />
                          <ToolContent>
                            <ToolInput input={tp.input} />
                            <ToolOutput
                              output={renderToolOutput(tp)}
                              errorText={tp.errorText}
                            />
                          </ToolContent>
                        </Tool>
                      );
                    }
                    return null;
                  })}
                </MessageContent>
              </Message>
            ))
          )}
        </ConversationContent>
      </Conversation>

      {error && <ErrorBanner message={error.message} />}

      <div className="border-hairline border-t p-3">
        <PromptInput
          onSubmit={submit}
          className="border-hairline bg-canvas-elevated rounded-[12px] border shadow-[0px_1px_1px_rgba(0,0,0,0.04)]"
        >
          <PromptInputBody>
            <PromptInputTextarea placeholder="Describe the flow you want to test…" />
          </PromptInputBody>
          <PromptInputFooter className="px-2 pb-2">
            <PromptInputTools />
            <PromptInputSubmit status={status} onStop={() => stop()} />
          </PromptInputFooter>
        </PromptInput>
      </div>
    </div>
  );
}

/** Human-in-the-loop input (e.g. OTP). Renders while the agent is paused. */
function WaitForInput({
  part,
  onSubmit,
}: {
  part: ToolUIPart;
  onSubmit: (value: string) => void;
}) {
  const input = part.input as { prompt?: string; secret?: boolean } | undefined;
  const [value, setValue] = useState("");

  if (part.state === "output-available") {
    return (
      <div className="border-hairline bg-hairline-soft flex items-center gap-2 rounded-[8px] border px-3 py-2 text-[13px]">
        <KeyRound className="text-mute size-3.5" />
        <span className="text-body">Provided.</span>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim()) onSubmit(value.trim());
      }}
      className="border-link/30 bg-link-soft/30 rounded-[8px] border p-3"
    >
      <div className="text-ink mb-2 flex items-center gap-1.5 text-[13px] font-medium">
        <KeyRound className="text-link size-3.5" />
        {input?.prompt ?? "The agent needs a value from you"}
      </div>
      <div className="flex items-center gap-2">
        <input
          type={input?.secret ? "password" : "text"}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoFocus
          autoComplete="one-time-code"
          placeholder="Enter value…"
          className="border-hairline bg-canvas-elevated text-ink placeholder:text-faint focus:border-link/40 focus:ring-link/15 w-full rounded-[6px] border px-2.5 py-1.5 text-[13px] outline-none focus:ring-2"
        />
        <Button
          type="submit"
          className="bg-ink text-primary-foreground hover:bg-ink/90 h-8 rounded-[6px] px-3 text-[13px]"
          disabled={!value.trim()}
        >
          Send
        </Button>
      </div>
    </form>
  );
}

/** Compact, readable output for our tool results. */
function renderToolOutput(part: ToolUIPart): React.ReactNode {
  const out = part.output as
    | {
        ok?: boolean;
        message?: string;
        error?: string;
        snapshot?: string;
        fileName?: string;
        code?: string;
      }
    | undefined;
  if (!out) return undefined;

  if (part.type === "tool-writeSpec" && out.fileName) {
    return (
      <div className="space-y-2">
        <p className="text-ink text-[13px] font-medium">Saved {out.fileName}</p>
        {out.code && (
          <pre className="border-hairline bg-canvas max-h-64 overflow-auto rounded-[8px] border p-2 font-mono text-[11px] leading-4">
            {out.code}
          </pre>
        )}
      </div>
    );
  }
  if (out.snapshot) {
    return (
      <pre className="max-h-48 overflow-auto font-mono text-[11px] leading-4">
        {out.snapshot}
      </pre>
    );
  }
  return <span className="text-[13px]">{out.message ?? out.error}</span>;
}

function ErrorBanner({ message }: { message: string }) {
  const needsSetup = /provider|api key|configured/i.test(message);
  return (
    <div className="border-hairline bg-canvas-elevated mx-3 mb-1 flex items-start gap-2 rounded-[8px] border px-3 py-2">
      <AlertTriangle className="text-warning mt-0.5 size-4 shrink-0" />
      <div className="text-[13px] leading-5">
        <p className="text-body">{message}</p>
        {needsSetup && (
          <Link href="/setup" className="text-link hover:text-link-deep">
            Open Setup →
          </Link>
        )}
      </div>
    </div>
  );
}
