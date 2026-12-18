import type { TestRow } from "./runView";

export type TestState = "running" | "held" | "failed" | "fixed" | "unresolved";

export const TEST_STATE_WORD: Record<TestState, string> = {
  running: "Running",
  held: "Held",
  failed: "Failed",
  fixed: "Failed, then fixed",
  unresolved: "Failed, still failing",
};

// Where a test stands in its round: not judged yet, held, or failed and then fixed or not.
export function testStateOf(row: TestRow): TestState {
  const { result, rerun } = row;
  if (!result) return "running";
  if (result.passed) return "held";
  if (!rerun) return "failed";
  return rerun.passed ? "fixed" : "unresolved";
}
