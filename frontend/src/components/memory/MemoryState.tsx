import { BookOpen, BookX } from "lucide-react";
import { memoryStateOf } from "../../lib/memoryState";
import type { RunView } from "../../lib/runView";

// What memory is doing in this run, in words and not only an icon: "Memory ON, recalled 3, stored 1"
// or "Memory OFF, nothing recalled". A replay says it was recorded that way.
export function MemoryState({
  view,
  origin,
}: {
  view: RunView;
  origin: "recorded" | "live";
}) {
  const state = memoryStateOf(view);
  const Icon = state.on ? BookOpen : BookX;
  const words =
    origin === "recorded" ? `Recorded with ${state.words}` : state.words;
  return (
    <span
      className={state.on ? "chip violet memory-state" : "chip memory-state"}
      data-memory={state.on ? "on" : "off"}
      data-testid="memory-state"
    >
      <Icon size={14} aria-hidden="true" />
      {words}
    </span>
  );
}
