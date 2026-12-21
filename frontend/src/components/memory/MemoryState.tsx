import { BookOpen, BookX } from "lucide-react";
import { recordedWords } from "../../copy/memory";
import { useView } from "../../copy/view";
import { memoryStateOf } from "../../lib/memoryState";
import type { RunView } from "../../lib/runView";

// What memory is doing in this run, in words and not only an icon: "Memory found 3 earlier lessons
// and saved 1 new one." in Plain, "Memory ON, recalled 3, stored 1" in Technical. A replay says it
// was recorded that way.
export function MemoryState({
  view,
  origin,
}: {
  view: RunView;
  origin: "recorded" | "live";
}) {
  const mode = useView();
  const state = memoryStateOf(view, mode);
  const Icon = state.on ? BookOpen : BookX;
  const words =
    origin === "recorded" ? recordedWords(mode, state.words) : state.words;
  return (
    <span
      className={state.on ? "chip violet memory-state" : "chip memory-state"}
      data-memory={state.on ? "on" : "off"}
      data-mode={mode}
      data-testid="memory-state"
    >
      <Icon size={mode === "plain" ? 16 : 14} aria-hidden="true" />
      {words}
    </span>
  );
}
