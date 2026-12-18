import type { Dispatch } from "react";
import { api } from "../api";
import type { SessionAction } from "../lib/session";
import type { RunEvent } from "../types";

// How long the page keeps asking for a stream that was cut (a restart, a deploy): 30 tries, 2 s apart.
export const STREAM_RETRY_MS = 2000;
export const STREAM_RETRIES = 30;

export function parseEvent(raw: string): RunEvent | null {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === "object" &&
      value !== null &&
      "sequence" in value &&
      "kind" in value
      ? (value as RunEvent)
      : null;
  } catch {
    return null;
  }
}

// Follows one live run: replays its persisted events, then follows it until it settles. A restart
// or a deploy cuts the stream for a few seconds (the proxy answers 503, which an EventSource does
// not retry by itself), so the page asks again every couple of seconds for about a minute before
// it says the connection is lost, and picks the events up where they stopped. Returns what stops it.
export function followRun(
  liveId: string,
  index: number,
  dispatch: Dispatch<SessionAction>,
): () => void {
  let disposed = false;
  let source: EventSource | null = null;
  let timer: number | undefined;
  let lastSequence = -1;
  let failures = 0;
  const settle = () => {
    source?.close();
    if (!disposed) dispatch({ type: "settled", index });
  };
  const lose = () => {
    source?.close();
    dispatch({
      type: "notice",
      index,
      message:
        "Lost the connection to the backend while the run was in progress.",
    });
    dispatch({ type: "settled", index });
  };
  const connect = () => {
    const after = lastSequence >= 0 ? `?after=${lastSequence}` : "";
    const current = new EventSource(
      `/api/runs/${encodeURIComponent(liveId)}/events${after}`,
    );
    source = current;
    current.onmessage = (message: MessageEvent<string>) => {
      const event = parseEvent(message.data);
      if (!event || disposed) return;
      failures = 0;
      lastSequence = Math.max(lastSequence, event.sequence);
      dispatch({ type: "events", index, events: [event] });
      if (event.kind === "completed")
        void api
          .run(liveId)
          .then((record) => {
            if (!disposed) dispatch({ type: "merge", index, record });
          })
          .catch(() => undefined)
          .finally(settle);
    };
    current.onerror = () => {
      void api
        .run(liveId)
        .then((record) => {
          if (disposed) return;
          failures = 0;
          dispatch({ type: "merge", index, record });
          if (["completed", "failed", "interrupted"].includes(record.status))
            settle();
          else if (current.readyState === EventSource.CLOSED)
            timer = window.setTimeout(connect, STREAM_RETRY_MS);
        })
        .catch(() => {
          if (disposed) return;
          current.close();
          failures += 1;
          if (failures >= STREAM_RETRIES) lose();
          else timer = window.setTimeout(connect, STREAM_RETRY_MS);
        });
    };
  };
  connect();
  return () => {
    disposed = true;
    window.clearTimeout(timer);
    source?.close();
  };
}
