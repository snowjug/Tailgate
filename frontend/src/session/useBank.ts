import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api";
import { fromSnapshot, type VaultData } from "../lib/bank";
import { describeError, type FriendlyError } from "../lib/errors";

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
export function useBank(
  enabled: boolean,
  key: string,
): { state: BankState; refresh: () => void } {
  const [state, setState] = useState<BankState>({
    phase: "loading",
    data: null,
  });
  const [attempt, setAttempt] = useState(0);
  const latest = useRef(0);

  const load = useCallback(() => {
    const mine = ++latest.current;
    setState((previous) =>
      previous.phase === "ready"
        ? { ...previous, refreshing: true }
        : { phase: "loading", data: null },
    );
    api
      .bank()
      .then((response) => {
        if (mine !== latest.current) return;
        if (!response.available)
          setState({
            phase: "unavailable",
            reason: response.reason ?? "Memory is not configured.",
          });
        else
          setState({
            phase: "ready",
            bank: response.bank,
            data: response.bank_exists ? fromSnapshot(response) : null,
            refreshing: false,
          });
      })
      .catch((error: unknown) => {
        if (mine === latest.current)
          setState({ phase: "failed", error: describeError(error, "memory") });
      });
  }, []);

  useEffect(() => {
    if (!enabled) return;
    load();
    return () => {
      latest.current += 1;
    };
  }, [enabled, key, attempt, load]);

  return { state, refresh: () => setAttempt((count) => count + 1) };
}
