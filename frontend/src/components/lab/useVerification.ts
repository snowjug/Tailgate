import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api";
import {
  summarise,
  verifyFiles,
  type FileResult,
  type Summary,
} from "../../lib/lab/verify";
import type { Verification } from "../../types";

export type BrowserCheck =
  | { phase: "idle" }
  | { phase: "running"; done: number; total: number; results: FileResult[] }
  | { phase: "done"; results: FileResult[]; summary: Summary };

export type ServerCheck =
  | { phase: "idle" }
  | { phase: "running" }
  | { phase: "done"; result: Verification }
  | { phase: "failed"; message: string };

interface Slot {
  browser: BrowserCheck;
  server: ServerCheck;
}

const IDLE: Slot = { browser: { phase: "idle" }, server: { phase: "idle" } };

// Both verifications, kept per benchmark so switching away and back loses nothing. A result that
// arrives after the user has moved on is dropped rather than shown against the wrong benchmark.
export function useVerification(
  id: string | null,
  files: Record<string, string> | undefined,
) {
  const [slots, setSlots] = useState<Record<string, Slot>>({});
  const runs = useRef<Record<string, number>>({});
  const controllers = useRef(new Set<AbortController>());

  useEffect(() => {
    const live = controllers.current;
    return () => live.forEach((controller) => controller.abort());
  }, []);

  const patch = useCallback((key: string, change: Partial<Slot>) => {
    setSlots((previous) => ({
      ...previous,
      [key]: { ...(previous[key] ?? IDLE), ...change },
    }));
  }, []);

  const checkInBrowser = useCallback(async () => {
    if (!id || !files) return;
    const run = (runs.current[`${id}:browser`] =
      (runs.current[`${id}:browser`] ?? 0) + 1);
    const current = () => runs.current[`${id}:browser`] === run;
    const total = Object.keys(files).length;
    const controller = new AbortController();
    controllers.current.add(controller);
    patch(id, { browser: { phase: "running", done: 0, total, results: [] } });
    const results = await verifyFiles(
      files,
      (name) => api.evidenceFile(id, name, controller.signal),
      (progress) => {
        if (current())
          patch(id, { browser: { phase: "running", ...progress } });
      },
    );
    controllers.current.delete(controller);
    if (current())
      patch(id, {
        browser: { phase: "done", results, summary: summarise(total, results) },
      });
  }, [id, files, patch]);

  const checkOnServer = useCallback(async () => {
    if (!id) return;
    const run = (runs.current[`${id}:server`] =
      (runs.current[`${id}:server`] ?? 0) + 1);
    patch(id, { server: { phase: "running" } });
    try {
      const result = await api.verifyEvidence(id);
      if (runs.current[`${id}:server`] === run)
        patch(id, { server: { phase: "done", result } });
    } catch (error) {
      if (runs.current[`${id}:server`] === run)
        patch(id, {
          server: {
            phase: "failed",
            message:
              error instanceof Error ? error.message : "The check did not run.",
          },
        });
    }
  }, [id, patch]);

  const slot = (id && slots[id]) || IDLE;
  return {
    browser: slot.browser,
    server: slot.server,
    checkInBrowser,
    checkOnServer,
  };
}
