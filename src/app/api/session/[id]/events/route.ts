import { getLatestFrame, subscribe, type Frame } from "@/lib/browser/session";

// Long-lived SSE stream of browser screenshots → Node.js runtime.
export const runtime = "nodejs";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const encoder = new TextEncoder();

  let unsubscribe: (() => void) | null = null;
  let ping: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream({
    start(controller) {
      const safeEnqueue = (chunk: string) => {
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          /* stream already closed */
        }
      };
      const send = (frame: Frame) =>
        safeEnqueue(`data: ${JSON.stringify(frame)}\n\n`);

      // Send the current frame immediately so late subscribers see state.
      const latest = getLatestFrame(id);
      if (latest) send(latest);

      unsubscribe = subscribe(id, send);

      // Keep-alive comment to prevent idle connection timeouts.
      ping = setInterval(() => safeEnqueue(`: ping\n\n`), 15_000);
    },
    cancel() {
      unsubscribe?.();
      if (ping) clearInterval(ping);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
