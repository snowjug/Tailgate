import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "../api";
import { fromSnapshot, type VaultData } from "../lib/bank";
import { describeError, type FriendlyError } from "../lib/errors";
import type { BankSnapshot } from "../types";

// Whose notebook to read: the shared one, or the visitor's own (a public server, a visitor).
export type BankScope = "curated" | "own";
export type Visitor = NonNullable<BankSnapshot["visitor"]>;

export type BankState =
  | { phase: "loading"; data: VaultData | null }
  | {
      phase: "ready";
      data: VaultData | null;
      bank: string;
      refreshing: boolean;
    }
  | { phase: "unavailable"; reason: string }
  | { phase: "failed"; error: FriendlyError };

// Reads the real bank from the backend. While a refresh is under way the last good picture stays
// on screen; after a failure nothing from before is kept, so a stale bank is never shown as live.
// Asking for the other bank never keeps the first one's picture: a lesson of the shared bank must
// not be on screen while the visitor's own is being read. `visitor` is what the server last said
// the visitor has of their own, kept through a reload or a failure so that the way back stays.
export function useBank(
  enabled: boolean,
  key: string,
  scope: BankScope = "curated",
): { state: BankState; refresh: () => void; visitor: Visitor | null } {
  const [state, setState] = useState<BankState>({
    phase: "loading",
    data: null,
  });
  const [visitor, setVisitor] = useState<Visitor | null>(null);
  const [attempt, setAttempt] = useState(0);
  const latest = useRef(0);
  const shown = useRef<BankScope | null>(null);

  const load = useCallback(() => {
    const mine = ++latest.current;
    const keep = shown.current === scope;
    setState((previous) =>
      previous.phase === "ready" && keep
        ? { ...previous, refreshing: true }
        : { phase: "loading", data: null },
    );
    const unavailable = (reason: string) => {
      shown.current = null;
      setState({ phase: "unavailable", reason });
    };
    api
      .bank(scope)
      .then((response) => {
        if (mine !== latest.current) return;
        if (!response.available)
          return unavailable(response.reason ?? "Memory is not configured.");
        // A server that does not know `?scope=own` answers with the shared bank: that is never
        // shown as the visitor's own.
        if (scope === "own" && response.scope !== "own")
          return unavailable("This server cannot show a visitor's own bank.");
        shown.current = scope;
        setVisitor(response.visitor ?? null);
        setState({
          phase: "ready",
          bank: response.bank,
          data: response.bank_exists ? fromSnapshot(response) : null,
          refreshing: false,
        });
      })
      .catch((error: unknown) => {
        if (mine !== latest.current) return;
        if (
          scope === "own" &&
          error instanceof ApiError &&
          error.status === 422
        )
          return unavailable(error.message);
        shown.current = null;
        setState({ phase: "failed", error: describeError(error, "memory") });
      });
  }, [scope]);

  useEffect(() => {
    if (!enabled) return;
    load();
    return () => {
      latest.current += 1;
    };
  }, [enabled, key, attempt, load]);

  return { state, refresh: () => setAttempt((count) => count + 1), visitor };
}
