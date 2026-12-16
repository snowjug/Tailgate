import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api";
import { describeError, type FriendlyError } from "../lib/errors";
import type { Evidence, Quota } from "../types";

export const EVIDENCE_POLL_MS = 10_000;

export interface EvidenceState {
  evidence: Evidence | null;
  quota: Quota | null;
  error: FriendlyError | null;
  loading: boolean;
  checkedAt: number | null;
}

// Loads the validated benchmark and keeps checking while the Lab is open, because a real
// benchmark on the free tier may run for hours and the numbers arrive only when it finishes.
export function useEvidence(enabled: boolean): EvidenceState & {
  refresh: () => void;
} {
  const [state, setState] = useState<EvidenceState>({
    evidence: null,
    quota: null,
    error: null,
    loading: true,
    checkedAt: null,
  });
  const latest = useRef(0);

  const load = useCallback(() => {
    const mine = ++latest.current;
    // The quota estimate refills over time, so ask the server again with the progress.
    void Promise.allSettled([api.evidence(), api.health()]).then(
      ([evidence, health]) => {
        if (mine !== latest.current) return;
        const quota =
          health.status === "fulfilled" ? (health.value.quota ?? null) : null;
        setState((previous) =>
          evidence.status === "fulfilled"
            ? {
                evidence: evidence.value,
                quota,
                error: null,
                loading: false,
                checkedAt: Date.now(),
              }
            : {
                // Validated numbers stay valid when the backend goes away.
                evidence: previous.evidence,
                quota: previous.quota,
                error: describeError(evidence.reason, "evidence"),
                loading: false,
                checkedAt: Date.now(),
              },
        );
      },
    );
  }, []);

  useEffect(() => {
    if (!enabled) return;
    load();
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "hidden") load();
    }, EVIDENCE_POLL_MS);
    return () => {
      latest.current += 1;
      window.clearInterval(timer);
    };
  }, [enabled, load]);

  return { ...state, refresh: load };
}
