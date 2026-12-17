import type { StepTarget } from "./memoryOps";

const WAIT_MS = 1500;

// After navigating to the Arena, finds the node a memory call fed, opens it in the inspector and
// moves focus to it. The Arena draws its graph a moment after it opens, so this keeps looking.
export function focusStep(target: StepTarget, wait = WAIT_MS): () => void {
  if (!target.nodeId) return () => undefined;
  const id = `node-${target.nodeId}`;
  const started = performance.now();
  let frame = 0;
  const look = () => {
    const node = document.getElementById(id);
    if (node) {
      if (node.getAttribute("aria-pressed") === "false") node.click();
      node.focus({ preventScroll: true });
      node.scrollIntoView({ block: "center" });
    } else if (performance.now() - started < wait) {
      frame = requestAnimationFrame(look);
    }
  };
  frame = requestAnimationFrame(look);
  return () => cancelAnimationFrame(frame);
}
