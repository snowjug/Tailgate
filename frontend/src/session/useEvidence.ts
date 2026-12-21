import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api";
import { useView } from "../copy/view";
import { describeError, type FriendlyError } from "../lib/errors";
import { STATIC } from "../static";
import type { Evidence } from "../types";

export const EVIDENCE_POLL_MS = 10_000;

// The static page has no backend to blame: its evidence files simply did not load.
const STATIC_PROBLEM: FriendlyError = {
  title: "The benchmark data did not load",
  message: "evidence/index.json is not next to this page.",
  hint: "Reload the page. Nothing on it needs a backend.",
  offline: false,
};

export interface EvidenceState {
  evidence: Evidence | null;
  error: FriendlyError | null;
  loading: boolean;
}

// What went wrong is kept as it happened and put into words when it is shown, so that switching
// between the Plain and the Technical words changes a problem that is already on the screen.
interface Loaded {
  evidence: Evidence | null;
  failure: { reason: unknown } | null;
  loading: boolean;
}

// Loads every benchmark and keeps checking while the Lab is open, because a real benchmark on
// the free tier may run for hours and grows pair by pair. Exported evidence never changes.
export function useEvidence(enabled: boolean): EvidenceState & {
  refresh: () => void;
} {
  const view = useView();
  const [state, setState] = useState<Loaded>({
    evidence: null,
    failure: null,
    loading: true,
  });
  const latest = useRef(0);

  const load = useCallback(() => {
    const mine = ++latest.current;
    api
      .evidence()
      .then((evidence) => {
        if (mine === latest.current)
          setState({ evidence, failure: null, loading: false });
      })
      .catch((reason: unknown) => {
        if (mine !== latest.current) return;
        // Validated numbers stay valid when the backend goes away.
        setState((previous) => ({
          evidence: previous.evidence,
          failure: { reason },
          loading: false,
        }));
      });
  }, []);

  useEffect(() => {
    if (!enabled) return;
    load();
    const timer = STATIC
      ? undefined
      : window.setInterval(() => {
          if (document.visibilityState !== "hidden") load();
        }, EVIDENCE_POLL_MS);
    return () => {
      latest.current += 1;
      window.clearInterval(timer);
    };
  }, [enabled, load]);

  const refresh = useCallback(() => {
    setState((previous) => ({ ...previous, loading: true }));
    load();
  }, [load]);

  const error = useMemo(
    () =>
      state.failure === null
        ? null
        : STATIC
          ? STATIC_PROBLEM
          : describeError(state.failure.reason, "evidence", view),
    [state.failure, view],
  );

  return {
    evidence: state.evidence,
    error,
    loading: state.loading,
    refresh,
  };
}
