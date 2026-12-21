import { BookCheck, BookOpen, Library } from "lucide-react";
import { MEMORY } from "../../copy/memory";
import { fill } from "../../copy/template";
import { useView, type ViewMode } from "../../copy/view";
import { wordsFor } from "../../copy/words";
import { listOf } from "../../lib/changes";
import { formatDate } from "../../lib/format";
import { domainLabel } from "../../lib/labels";
import { lessonWords } from "../../lib/lessons";
import {
  groupLessons,
  matchOrder,
  memoryBlockOf,
  memorySummary,
  type LessonGroup,
  type MemoryBlock as BlockData,
  type RecalledLesson,
  type StoredLesson,
} from "../../lib/memoryState";
import type { RunView } from "../../lib/runView";
import { useMediaQuery } from "../../session/useMediaQuery";
import { MemoryState } from "./MemoryState";

// What the bank knows about a lesson beyond what the run recorded: when it was verified and how
// many runs reused it. Absent when the bank cannot be read, and then it is simply not said.
export interface LessonFacts {
  verifiedAt: string | null;
  reused: number | null;
}

type LookUp = ((id: string) => LessonFacts | null) | undefined;

// The list of lessons opens by itself only where there is room for it.
const WIDE = "(min-width: 1100px)";

const T = MEMORY.technical.block;
const S = MEMORY.plain.summary;
const P = MEMORY.plain.list;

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
function TechnicalMatch({ lesson }: { lesson: RecalledLesson }) {
  if (lesson.shared.length)
    return (
      <p className="lesson-match" data-match="plan">
        {T.matchPlan} <Ids ids={lesson.shared} />.
      </p>
    );
  if (lesson.ran.length)
    return (
      <p className="lesson-match" data-match="class">
        {T.matchClass} <Ids ids={lesson.ran.map((match) => match.testId)} />
        {T.matchClassTail}
      </p>
    );
  return (
    <p className="lesson-match" data-match="none">
      {T.matchNone}
    </p>
  );
}

function technicalFacts(
  lesson: RecalledLesson,
  known: LessonFacts | null,
): string {
  const parts = [domainLabel(lesson.domain)];
  if (known?.verifiedAt)
    parts.push(fill(T.verified, { date: formatDate(known.verifiedAt) }));
  if (known?.reused != null)
    parts.push(
      known.reused === 0 ? T.notReused : fill(T.reused, { n: known.reused }),
    );
  return parts.join(" · ");
}

function TechnicalStored({ lesson }: { lesson: StoredLesson }) {
  return (
    <li>
      <p className="lesson-title">{lesson.label}</p>
      <p className="lesson-meta">
        <code className="mono">{lesson.testId}</code>
        {" · "}
        {lesson.fixed ? T.fixed : T.unfixed}
      </p>
    </li>
  );
}

// The lists as the builders have always read them: the lessons as recorded, with their ids.
function TechnicalColumns({
  block,
  lessonFacts,
}: {
  block: BlockData;
  lessonFacts: LookUp;
}) {
  const { state, recalled, stored } = block;
  const groups = groupLessons(recalled);
  return (
    <div className="memory-cols">
      <div>
        <h3>
          {T.recalledTitle}
          {state.recalled !== null && <b> · {state.recalled}</b>}
          {state.recalled !== null && groups.length < state.recalled && (
            <span className="memory-different">
              {" "}
              · {fill(T.different, { n: groups.length })}
            </span>
          )}
        </h3>
        {state.recalled === null && (
          <p className="memory-none">{T.notRecalled}</p>
        )}
        {state.recalled === 0 && (
          <p className="memory-none">
            {T.nothingRecalled}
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
                    title={fill(T.countTitle, { n: ids.length })}
                  >
                    {" "}
                    {fill(T.count, { n: ids.length })}
                  </b>
                )}
              </p>
              <p className="lesson-meta">
                {ids.length > 1
                  ? domainLabel(lesson.domain)
                  : technicalFacts(lesson, lessonFacts?.(lesson.id) ?? null)}
              </p>
              <TechnicalMatch lesson={lesson} />
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h3>
          {T.storedTitle}
          {state.finished && <b> · {state.stored}</b>}
        </h3>
        {!state.finished && stored.length === 0 && (
          <p className="memory-none">{T.storedLater}</p>
        )}
        {state.finished && stored.length === 0 && (
          <p className="memory-none">
            {T.nothingStored}
            {state.whyNotStored ? `: ${state.whyNotStored}` : ""}.
          </p>
        )}
        <ul className="lessons-list">
          {stored.map((lesson) => (
            <TechnicalStored key={lesson.experienceId} lesson={lesson} />
          ))}
        </ul>
      </div>
    </div>
  );
}

function Header({
  view,
  origin,
  mode,
}: {
  view: RunView;
  origin: "recorded" | "live";
  mode: ViewMode;
}) {
  return (
    <header className="memory-block-head">
      <h2 id="memory-block-title">
        <Library size={18} aria-hidden="true" />
        {MEMORY[mode].heading}
      </h2>
      <MemoryState view={view} origin={origin} />
    </header>
  );
}

function TechnicalBlock({
  block,
  view,
  origin,
  lessonFacts,
}: {
  block: BlockData;
  view: RunView;
  origin: "recorded" | "live";
  lessonFacts: LookUp;
}) {
  return (
    <section
      className="memory-block glass"
      aria-labelledby="memory-block-title"
      data-memory={block.state.on ? "on" : "off"}
      data-mode="technical"
      data-testid="memory-block"
    >
      <Header view={view} origin={origin} mode="technical" />
      {!block.state.on ? (
        <p className="memory-none">{T.off}</p>
      ) : (
        <TechnicalColumns block={block} lessonFacts={lessonFacts} />
      )}
    </section>
  );
}

function Names({ items }: { items: string[] }) {
  return (
    <ul className="lesson-names">
      {items.map((name, index) => (
        <li key={`${index}-${name}`}>{name}</li>
      ))}
    </ul>
  );
}

// What a lesson matched, in everyday words: the protections the plan shares with the lesson's fix,
// or the kind of situation the Referee tried, or that none of it came up.
function PlainMatch({ lesson }: { lesson: RecalledLesson }) {
  const words = wordsFor("plain");
  if (lesson.shared.length)
    return (
      <div className="lesson-match" data-match="plan">
        <p>{P.matchPlan}</p>
        <Names items={lesson.shared.map((id) => words.counter(id).name)} />
      </div>
    );
  const tried = [...new Set(lesson.ran.map((match) => match.testId))];
  if (tried.length)
    return (
      <div className="lesson-match" data-match="class">
        <p>{P.matchTried}</p>
        <Names items={tried.map((id) => words.test(id).title)} />
      </div>
    );
  return (
    <p className="lesson-match" data-match="none">
      {P.matchNone}
    </p>
  );
}

function PlainLesson({ group }: { group: LessonGroup }) {
  const { lesson, runs } = group;
  const known = lessonWords(lesson.failureClass, "plain");
  const world = lesson.domain
    ? wordsFor("plain").world(lesson.domain).title
    : "";
  return (
    <li>
      <p className="lesson-title">
        <BookOpen size={16} aria-hidden="true" />
        {known ? known.sentence : P.unknown}
      </p>
      <p className="lesson-meta">
        {world && <span>{fill(P.from, { world })}</span>}{" "}
        {runs !== null && <span>{fill(P.proved, { n: runs })}</span>}
      </p>
      <PlainMatch lesson={lesson} />
      {!known && (
        <p className="lesson-ai" data-ai-notes="true">
          <b>{P.aiLabel}:</b> “{lesson.text}” {P.aiNote}
        </p>
      )}
    </li>
  );
}

function PlainSaved({ lesson }: { lesson: StoredLesson }) {
  return (
    <li>
      <p className="lesson-title">
        <BookCheck size={16} aria-hidden="true" />
        {fill(P.savedItem, { title: lesson.label })}
      </p>
      <p className="lesson-meta">{lesson.fixed ? P.fixed : P.unfixed}</p>
    </li>
  );
}

// One sentence says what Memory did and how many of the lessons it found match this plan; the
// lessons themselves are one tap away, and open by themselves on a wide screen.
function PlainBlock({
  block,
  view,
  origin,
  lessonFacts,
  wide,
}: {
  block: BlockData;
  view: RunView;
  origin: "recorded" | "live";
  lessonFacts: LookUp;
  wide: boolean;
}) {
  const { state, recalled, stored } = block;
  const groups = matchOrder(groupLessons(recalled));
  const notSaved = !state.on
    ? null
    : stored.length > 0
      ? null
      : !state.finished
        ? P.savedLater
        : state.whyNotStored
          ? fill(P.savedNone, { why: state.whyNotStored })
          : P.savedNoneBare;
  return (
    <section
      className="memory-block glass"
      aria-labelledby="memory-block-title"
      data-memory={state.on ? "on" : "off"}
      data-mode="plain"
      data-testid="memory-block"
    >
      <Header view={view} origin={origin} mode="plain" />
      <p className="memory-summary" data-testid="memory-summary">
        {memorySummary(block, "plain")}
      </p>
      {state.on && block.matched > 0 && <p className="memory-note">{S.note}</p>}
      {notSaved && <p className="memory-none">{notSaved}</p>}
      {state.on && (recalled.length > 0 || stored.length > 0) && (
        <details className="memory-details" open={wide}>
          <summary>{P.more}</summary>
          <div className="memory-body">
            <div className="memory-cols memory-plain">
              {recalled.length > 0 && (
                <div>
                  <h3>{P.foundTitle}</h3>
                  {groups.length < recalled.length && (
                    <p className="memory-different-note">
                      {fill(P.different, {
                        n: recalled.length,
                        m: groups.length,
                      })}
                    </p>
                  )}
                  <ul className="lessons-list">
                    {groups.map((group) => (
                      <PlainLesson key={group.lesson.id} group={group} />
                    ))}
                  </ul>
                </div>
              )}
              {stored.length > 0 && (
                <div>
                  <h3>{P.savedTitle}</h3>
                  {state.finished && (
                    <p className="memory-different-note">
                      {fill(P.savedCount, { n: stored.length })}
                    </p>
                  )}
                  <ul className="lessons-list">
                    {stored.map((lesson) => (
                      <PlainSaved key={lesson.experienceId} lesson={lesson} />
                    ))}
                  </ul>
                </div>
              )}
            </div>
            <details className="memory-technical" data-technical="true">
              <summary>{P.details}</summary>
              <div data-ai-notes="true">
                <p className="memory-ai-lead">
                  <b>{P.aiLabel}.</b> {P.aiLead}
                </p>
                <TechnicalColumns block={block} lessonFacts={lessonFacts} />
              </div>
            </details>
          </div>
        </details>
      )}
    </section>
  );
}

// The memory of one run: what Memory found before round 1 (and which of it matches the run's
// plan), what it saved, and, when there is nothing, why. Built from the run's record.
export function MemoryBlock({
  view,
  origin,
  lessonFacts,
}: {
  view: RunView;
  origin: "recorded" | "live";
  lessonFacts?: (id: string) => LessonFacts | null;
}) {
  const mode = useView();
  const wide = useMediaQuery(WIDE);
  const block = memoryBlockOf(view, mode);
  return mode === "plain" ? (
    <PlainBlock
      block={block}
      view={view}
      origin={origin}
      lessonFacts={lessonFacts}
      wide={wide}
    />
  ) : (
    <TechnicalBlock
      block={block}
      view={view}
      origin={origin}
      lessonFacts={lessonFacts}
    />
  );
}
