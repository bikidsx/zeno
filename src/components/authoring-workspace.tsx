"use client";

import { BrowserView, type BrowserFrame } from "@/components/browser-view";
import { ChatPanel } from "@/components/chat-panel";
import { useEffect, useState } from "react";

/**
 * Ties the authoring session together: one sessionId shared by the chat agent
 * and the live browser view. Screenshots arrive over SSE as the agent acts.
 */
export function AuthoringWorkspace({
  projectId,
  baseUrl,
}: {
  projectId: string;
  baseUrl: string;
}) {
  const [sessionId] = useState(() =>
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2)
  );
  const [frame, setFrame] = useState<BrowserFrame | null>(null);

  useEffect(() => {
    const es = new EventSource(`/api/session/${sessionId}/events`);
    es.onmessage = (evt) => {
      try {
        const data = JSON.parse(evt.data) as BrowserFrame;
        if (data.screenshot) setFrame(data);
      } catch {
        /* ignore malformed frames */
      }
    };
    es.onerror = () => {
      // EventSource auto-reconnects; nothing to do.
    };
    return () => es.close();
  }, [sessionId]);

  return (
    <main className="flex min-h-0 flex-1">
      <ChatPanel sessionId={sessionId} projectId={projectId} />
      <BrowserView
        frame={frame}
        baseUrl={baseUrl}
        sessionId={sessionId}
        projectId={projectId}
      />
    </main>
  );
}
