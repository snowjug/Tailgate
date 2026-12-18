import { BookOpen, Library } from "lucide-react";
import { formatDate } from "../../lib/format";
import { domainLabel } from "../../lib/labels";
import {
  groupLessons,
  memoryBlockOf,
  type RecalledLesson,
  type StoredLesson,
} from "../../lib/memoryState";
import { listOf } from "../../lib/changes";
import type { RunView } from "../../lib/runView";
import { MemoryState } from "./MemoryState";

// What the bank knows about a lesson beyond what the run recorded: when it was verified and how
// many runs reused it. Absent when the bank cannot be read, and then it is simply not said.
export interface LessonFacts {
  verifiedAt: string | null;
  reused: number | null;
}

function Ids({ ids }: { ids: string[] }) {
  return listOf(ids).map((part, index) =>
    typeof part === "string" ? (
      part
    ) : (
      <code key={index} className="mono">
        {part.id}
      </code>
    ),
  );
}

// "Matches" is an overlap the Verifier's own data shows, never a claim that the lesson caused it.
function Match({ lesson }: { lesson: RecalledLesson }) {
  if (lesson.shared.length)
    return (
      <p className="lesson-match" data-match="plan">
        Matches the plan: its fix and this run's plan both include{" "}
        <Ids ids={lesson.shared} />.
      </p>
    );
  if (lesson.ran.length)
    return (
      <p className="lesson-match" data-match="class">
        The Verifier ran <Ids ids={lesson.ran.map((match) => match.testId)} />,
        a test of the same failure class.
      </p>
    );
  return (
    <p className="lesson-match" data-match="none">
      No test of this failure class ran in this run.
    </p>
  );
}

function facts(lesson: RecalledLesson, known: LessonFacts | null): string {
  const parts = [domainLabel(lesson.domain)];
  if (known?.verifiedAt) parts.push(`verified ${formatDate(known.verifiedAt)}`);
  if (known?.reused != null)
    parts.push(
      known.reused === 0
        ? "not reused yet"
        : `reused by ${known.reused} run${known.reused === 1 ? "" : "s"}`,
    );
  return parts.join(" · ");
}

function Stored({ lesson }: { lesson: StoredLesson }) {
  return (
    <li>
      <p className="lesson-title">{lesson.label}</p>
      <p className="lesson-meta">
        <code className="mono">{lesson.testId}</code>
        {" · "}
        {lesson.fixed ? "stored with a verified fix" : "stored without a fix"}
      </p>
    </li>
  );
}

// The memory of one run: the lessons it recalled before round 1 (and which of them match its
// plan), the lessons it stored, and, when there are none, why. Built from the run's record.
export function MemoryBlock({
  view,
  origin,
  lessonFacts,
}: {
  view: RunView;
  origin: "recorded" | "live";
  lessonFacts?: (id: string) => LessonFacts | null;
}) {
  const { state, recalled, stored } = memoryBlockOf(view);
  const groups = groupLessons(recalled);
  return (
    <section
      className="memory-block glass"
      aria-labelledby="memory-block-title"
      data-memory={state.on ? "on" : "off"}
      data-testid="memory-block"
    >
      <header className="memory-block-head">
        <h2 id="memory-block-title">
          <Library size={18} aria-hidden="true" />
          Memory
        </h2>
        <MemoryState view={view} origin={origin} />
      </header>
      {!state.on ? (
        <p className="memory-none">
          Memory was off for this run: nothing recalled, nothing stored.
        </p>
      ) : (
        <div className="memory-cols">
          <div>
            <h3>
              Recalled before round 1
              {state.recalled !== null && <b> · {state.recalled}</b>}
              {state.recalled !== null && groups.length < state.recalled && (
                <span className="memory-different">
                  {" "}
                  · {groups.length} different
                </span>
              )}
            </h3>
            {state.recalled === null && (
              <p className="memory-none">Not recalled yet.</p>
            )}
            {state.recalled === 0 && (
              <p className="memory-none">
                Nothing was recalled
                {state.whyNotRecalled ? `: ${state.whyNotRecalled}` : ""}.
              </p>
            )}
            <ul className="lessons-list">
              {groups.map(({ lesson, ids }) => (
                <li key={lesson.id}>
                  <p className="lesson-title">
                    <BookOpen size={14} aria-hidden="true" />
                    {lesson.text}
                    {ids.length > 1 && (
                      <b
                        className="lesson-count"
                        title={`${ids.length} stored observations of this lesson`}
                      >
                        {" "}
                        ×{ids.length}
                      </b>
                    )}
                  </p>
                  <p className="lesson-meta">
                    {ids.length > 1
                      ? domainLabel(lesson.domain)
                      : facts(lesson, lessonFacts?.(lesson.id) ?? null)}
                  </p>
                  <Match lesson={lesson} />
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3>
              Stored by this run
              {state.finished && <b> · {state.stored}</b>}
            </h3>
            {!state.finished && stored.length === 0 && (
              <p className="memory-none">
                What the Verifier proves is stored when the run ends.
              </p>
            )}
            {state.finished && stored.length === 0 && (
              <p className="memory-none">
                Nothing was stored
                {state.whyNotStored ? `: ${state.whyNotStored}` : ""}.
              </p>
            )}
            <ul className="lessons-list">
              {stored.map((lesson) => (
                <Stored key={lesson.experienceId} lesson={lesson} />
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
