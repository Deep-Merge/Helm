import { getApiStatus, onApiStatus, type ApiStatus } from "@/services/api";
import type { LiveProjects, LiveStatus } from "@/types/project";

export interface LiveHandlers {
  onStatus: (s: LiveStatus) => void;
  onProjects: (p: LiveProjects) => void;
  onConnected: (connected: boolean) => void;
}

/**
 * Listens to the API's live discovery stream (server-sent events over fetch, so
 * the token goes in a header). Reconnects after drops and API restarts.
 * Returns a function that stops listening.
 */
export function connectLive(handlers: LiveHandlers): () => void {
  let stopped = false;
  let controller: AbortController | null = null;
  let retry: ReturnType<typeof setTimeout> | null = null;

  const schedule = (ms: number) => {
    if (stopped) return;
    if (retry) clearTimeout(retry);
    retry = setTimeout(() => void open(), ms);
  };

  const open = async () => {
    const status: ApiStatus = await getApiStatus();
    if (stopped) return;
    if (status.state !== "ready") return; // the api:status listener reopens when ready
    controller?.abort();
    controller = new AbortController();
    try {
      const res = await fetch(`${status.baseUrl}/live/events`, {
        headers: { Authorization: `Bearer ${status.token}` },
        signal: controller.signal,
      });
      if (!res.ok || !res.body) throw new Error(`live ${res.status}`);
      handlers.onConnected(true);
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        let cut: number;
        while ((cut = buffer.indexOf("\n\n")) >= 0) {
          dispatch(buffer.slice(0, cut), handlers);
          buffer = buffer.slice(cut + 2);
        }
      }
    } catch {
      /* dropped or aborted; reconnect below */
    }
    handlers.onConnected(false);
    schedule(3000);
  };

  const unlisten = onApiStatus((s) => {
    if (s.state === "ready") schedule(0);
    else controller?.abort();
  });
  void open();

  return () => {
    stopped = true;
    if (retry) clearTimeout(retry);
    controller?.abort();
    void unlisten.then((fn) => fn());
  };
}

function dispatch(block: string, handlers: LiveHandlers) {
  let event = "message";
  let data = "";
  for (const line of block.split("\n")) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) data += line.slice(5).trim();
  }
  if (!data) return;
  try {
    const payload: unknown = JSON.parse(data);
    if (event === "status") handlers.onStatus(payload as LiveStatus);
    else if (event === "projects") handlers.onProjects(payload as LiveProjects);
  } catch {
    /* ignore malformed event */
  }
}
