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
  PromptInputHeader,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
  usePromptInputAttachments,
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
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  Compass,
  Eye,
  FileCode2,
  FileText,
  Keyboard,
  KeyRound,
  MousePointerClick,
  Paperclip,
  Sparkles,
  X,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

// Documents the authoring agent can read as reference (Gemini/OpenAI file input).
const ACCEPT = "image/*,application/pdf,text/plain,text/markdown,text/csv,application/json";
const MAX_FILES = 5;
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB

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
  const [attachError, setAttachError] = useState<string | null>(null);

  function submit(message: PromptInputMessage) {
    const text = message.text?.trim();
    const files = message.files ?? [];
    // Allow sending with just attachments, or just text, or both.
    if (!text && files.length === 0) return;
    setAttachError(null);
    sendMessage({ text: text ?? "", files });
  }

  return (
    <div className="border-hairline bg-canvas relative flex w-[440px] shrink-0 flex-col border-r">
      {/* Header with animated energy underglow */}
      <div className="border-hairline relative flex items-center justify-between border-b px-5 py-3">
        <div className="flex items-center gap-2">
          <p className="eyebrow">Author</p>
          <span
            className={`size-1.5 rounded-full ${busy ? "energy-dot" : "bg-stone"}`}
            aria-hidden
          />
        </div>
        {busy && (
          <span className="text-primary flex items-center gap-1.5 text-[12px] font-medium">
            <Sparkles className="size-3.5 animate-pulse" />
            working
            <span className="inline-flex w-3 justify-start">
              <span className="animate-pulse">…</span>
            </span>
          </span>
        )}
        {busy && (
          <span className="energy-line absolute inset-x-0 -bottom-px h-px" aria-hidden />
        )}
      </div>

      <Conversation className="min-h-0 flex-1">
        <ConversationContent className="gap-4 px-5 py-5">
          {messages.length === 0 ? (
            <ConversationEmptyState className="h-full">
              {/* Energy orb */}
              <div className="relative mb-5 flex size-24 items-center justify-center">
                <span className="energy-ring absolute size-16 rounded-full" aria-hidden />
                <span
                  className="energy-ring absolute size-16 rounded-full"
                  style={{ animationDelay: "1.2s" }}
                  aria-hidden
                />
                <span className="energy-orb absolute size-16 rounded-full opacity-70" aria-hidden />
                <Sparkles className="text-primary relative size-7 drop-shadow-[0_0_8px_rgba(234,40,4,0.5)]" />
              </div>
              <h3 className="font-display text-ink text-[22px] font-bold tracking-[-0.02em]">
                Describe a flow to test
              </h3>
              <p className="text-body mt-2 max-w-xs text-[14px] leading-6">
                Tell the agent what to verify. It drives the browser on the right
                and writes a Playwright spec to your project.
              </p>
              <div className="mt-6 flex w-full max-w-sm flex-col gap-2.5">
                {SUGGESTIONS.map((s, idx) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => sendMessage({ text: s })}
                    className="energy-tile group border-hairline bg-surface-card text-body flex items-center gap-3 rounded-[12px] border px-3.5 py-3 text-left text-[13px] leading-5"
                  >
                    <span className="bg-primary/10 text-primary flex size-7 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold">
                      {idx + 1}
                    </span>
                    <span className="group-hover:text-ink flex-1 transition-colors">
                      {s}
                    </span>
                    <ArrowRight className="text-primary size-4 shrink-0 -translate-x-1 opacity-0 transition-all group-hover:translate-x-0 group-hover:opacity-100" />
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
                    // Uploaded reference documents (images render as thumbnails).
                    if (part.type === "file") {
                      return (
                        <MessageFilePart
                          key={`${message.id}-f${i}`}
                          mediaType={part.mediaType}
                          filename={part.filename}
                          url={part.url}
                        />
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
                      const meta = toolMeta(tp);
                      return (
                        <Tool key={`${message.id}-tool${i}`}>
                          <ToolHeader
                            type={tp.type}
                            state={tp.state}
                            title={meta.title}
                            icon={meta.icon}
                          />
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
      {attachError && (
        <div className="text-primary mx-3 mb-1 text-[12px]">{attachError}</div>
      )}

      <div className="border-hairline border-t p-3">
        <PromptInput
          onSubmit={submit}
          accept={ACCEPT}
          multiple
          maxFiles={MAX_FILES}
          maxFileSize={MAX_FILE_SIZE}
          globalDrop
          onError={(err) => setAttachError(err.message)}
          className="energy-input border-hairline bg-canvas-elevated rounded-[16px] border"
        >
          <PromptInputHeader>
            <AttachmentChips />
          </PromptInputHeader>
          <PromptInputBody>
            <PromptInputTextarea
              className="text-[14px]"
              placeholder="Describe the flow you want to test… (attach specs or requirements to guide it)"
            />
          </PromptInputBody>
          <PromptInputFooter className="items-center px-2.5 pb-2.5">
            <PromptInputTools className="gap-1.5">
              <AttachButton />
              <span className="text-ash hidden text-[11px] sm:inline">
                PDF · image · text
              </span>
            </PromptInputTools>
            <div className="flex items-center gap-2.5">
              <span className="text-ash hidden items-center gap-1 text-[11px] sm:flex">
                <kbd className="border-hairline bg-canvas rounded-[4px] border px-1 py-px font-mono text-[10px]">
                  ⏎
                </kbd>
                send
              </span>
              <PromptInputSubmit
                status={status}
                onStop={() => stop()}
                size="icon-sm"
                className="energy-send bg-primary text-on-primary hover:bg-primary-deep size-9 rounded-full"
              />
            </div>
          </PromptInputFooter>
        </PromptInput>
      </div>
    </div>
  );
}

/** Paperclip button — opens the file dialog for reference documents. */
function AttachButton() {
  const attachments = usePromptInputAttachments();
  return (
    <button
      type="button"
      onClick={attachments.openFileDialog}
      aria-label="Attach documents"
      title="Attach documents (PDF, images, text)"
      className="text-mute hover:bg-primary/10 hover:text-primary flex size-8 items-center justify-center rounded-full transition-colors"
    >
      <Paperclip className="size-4" />
    </button>
  );
}

/** Attached-file chips shown above the textarea, each removable. */
function AttachmentChips() {
  const attachments = usePromptInputAttachments();
  if (attachments.files.length === 0) return null;
  return (
    <div className="flex w-full flex-wrap gap-1.5">
      {attachments.files.map((file) => {
        const isImage = file.mediaType?.startsWith("image/");
        return (
          <span
            key={file.id}
            className="border-hairline bg-canvas text-body flex max-w-[180px] items-center gap-1.5 rounded-full border py-1 pr-1 pl-2 text-[12px]"
          >
            {isImage && file.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={file.url}
                alt={file.filename ?? "attachment"}
                className="size-4 shrink-0 rounded-[4px] object-cover"
              />
            ) : (
              <FileText className="text-mute size-3.5 shrink-0" />
            )}
            <span className="truncate">{file.filename ?? "file"}</span>
            <button
              type="button"
              onClick={() => attachments.remove(file.id)}
              aria-label={`Remove ${file.filename ?? "file"}`}
              className="text-mute hover:bg-hairline hover:text-ink flex size-4 shrink-0 items-center justify-center rounded-full transition-colors"
            >
              <X className="size-3" />
            </button>
          </span>
        );
      })}
    </div>
  );
}

/** A file part inside a rendered message (image thumbnail or doc chip). */
function MessageFilePart({
  mediaType,
  filename,
  url,
}: {
  mediaType: string;
  filename?: string;
  url: string;
}) {
  const isImage = mediaType?.startsWith("image/");
  if (isImage && url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt={filename ?? "attachment"}
        className="border-hairline max-h-40 w-auto rounded-[8px] border object-contain"
      />
    );
  }
  return (
    <span className="border-hairline bg-canvas text-body flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px]">
      <FileText className="text-mute size-3.5 shrink-0" />
      <span className="max-w-[220px] truncate">{filename ?? mediaType}</span>
    </span>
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

/** Human-friendly label + icon for a tool call, based on its input. */
function toolMeta(part: ToolUIPart): { title: string; icon: React.ReactNode } {
  const name = part.type.replace(/^tool-/, "");
  const input = (part.input ?? {}) as {
    url?: string;
    kind?: "visible" | "text" | "url";
    value?: string;
    title?: string;
  };
  const short = (s: string, n = 40) =>
    s.length > n ? `${s.slice(0, n)}…` : s;
  const prettyUrl = (u: string) =>
    short(u.replace(/^https?:\/\//, "").replace(/\/$/, ""), 32);

  switch (name) {
    case "navigate":
      return {
        title: input.url ? `Open ${prettyUrl(input.url)}` : "Open the page",
        icon: <Compass className="size-4" />,
      };
    case "snapshot":
      return { title: "Look at the page", icon: <Eye className="size-4" /> };
    case "click":
      return {
        title: "Click an element",
        icon: <MousePointerClick className="size-4" />,
      };
    case "fill":
      // Never echo the typed value here — it may be a password.
      return { title: "Fill in a field", icon: <Keyboard className="size-4" /> };
    case "assert": {
      let title = "Check the page";
      if (input.kind === "url")
        title = input.value ? `Check the URL is ${short(input.value, 28)}` : "Check the URL";
      else if (input.kind === "text")
        title = input.value ? `Check for “${short(input.value, 28)}”` : "Check the text";
      else if (input.kind === "visible") title = "Check something is visible";
      return { title, icon: <BadgeCheck className="size-4" /> };
    }
    case "waitForInput":
      return { title: "Ask you for a value", icon: <KeyRound className="size-4" /> };
    case "writeSpec":
      return {
        title: input.title ? `Write the test: “${short(input.title, 32)}”` : "Write the test spec",
        icon: <FileCode2 className="size-4" />,
      };
    default:
      return { title: name, icon: <Sparkles className="size-4" /> };
  }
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
      <AlertTriangle className="text-primary mt-0.5 size-4 shrink-0" />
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
