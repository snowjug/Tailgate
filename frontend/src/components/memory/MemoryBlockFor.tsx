import { useMemo } from "react";
import { fromRecording, type VaultData } from "../../lib/bank";
import type { RunSession } from "../../session/useRunSession";
import { useBank } from "../../session/useBank";
import { STATIC } from "../../static";
import { MemoryBlock, type LessonFacts } from "./MemoryBlock";

const lookup =
  (data: VaultData) =>
  (id: string): LessonFacts | null => {
    const lesson = data.lessons.find((entry) => entry.id === id);
    return lesson
      ? { verifiedAt: lesson.createdAt, reused: lesson.reuse.length }
      : null;
  };

// The memory block of the run on stage, with what the bank adds about each recalled lesson: from
// the live bank for a live run (read once, when the run has recalled something), from the
// recording itself for a replay. A bank that cannot be read leaves those facts out.
export function MemoryBlockFor({ run }: { run: RunSession }) {
  const { view, views, session } = run;
  const origin = session.origin ?? "live";
  const recalled = (view?.recalled?.lessons.length ?? 0) > 0;
  const { state } = useBank(
    origin === "live" && !STATIC && recalled,
    view?.id ?? "",
  );
  const lessonFacts = useMemo(() => {
    if (origin === "recorded") return lookup(fromRecording(views));
    return state.phase === "ready" && state.data
      ? lookup(state.data)
      : undefined;
  }, [origin, views, state]);
  if (!view) return null;
  return <MemoryBlock view={view} origin={origin} lessonFacts={lessonFacts} />;
}
