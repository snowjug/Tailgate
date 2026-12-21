import {
  BookOpen,
  FlaskConical,
  Link2Off,
  Minus,
  Sparkles,
} from "lucide-react";
import type { ReactNode } from "react";
import { NARRATOR } from "../../copy/narrator";
import {
  DRAWER,
  LESSON_COPY,
  hiddenLine,
  lessonCount,
  outcomeLine,
  usedTimes,
} from "../../copy/vault";
import { wordsFor } from "../../copy/words";
import type { VaultData, VaultLesson, VaultReuse } from "../../lib/bank";
import { chipKey, lessonKey, observationKey } from "../../lib/constellation";
import { formatWhen } from "../../lib/format";
import { domainGlyph } from "../../lib/glyphs";
import type { BankObservation, ReusedTest } from "../../types";
import {
  ConfigBody,
  DomainBody,
  Fact,
  HowToBody,
  LessonBody,
  ObservationBody,
  Pick,
  TestBody,
} from "./bodies";
import type { DetailContext } from "./details";
import { ProvenanceBadge } from "./ProvenanceBadge";
import {
  lessonSentence,
  situationLabel,
  testLabel,
  triedAgain,
  usedHere,
} from "./words";

// The details of a node in the Plain view: what it is, where it came from and how often it was used,
// in a few plain sentences. Everything an expert reads (ids, seeds, the stored sentence, the raw
// calls) is one step further down, in "Technical details", which is the Technical view's own
// content for the same node. What an AI wrote is only ever in a block that says so.

export function TechnicalDetails({ children }: { children: ReactNode }) {
  return (
    <details className="v-more v-tech" data-technical="true">
      <summary>{DRAWER.technical}</summary>
      <div className="v-tech-body">{children}</div>
    </details>
  );
}

function AiNotes({ children }: { children: ReactNode }) {
  return (
    <section className="v-ai" data-ai-notes="true">
      <h4>
        <Sparkles size={14} aria-hidden="true" />
        {NARRATOR.aiNotes}
      </h4>
      <p className="v-ai-lead">{NARRATOR.aiNotesLead}</p>
      {children}
    </section>
  );
}

function Outcome({ test }: { test: ReusedTest }) {
  return <span className="v-outcome">{outcomeLine(test)}</span>;
}

function Nothing({ children }: { children: ReactNode }) {
  return (
    <p className="v-none">
      <Link2Off size={16} aria-hidden="true" />
      {children}
    </p>
  );
}

function When({ at }: { at: string | null }) {
  const text = formatWhen(at);
  return text ? <span className="v-when">{text}</span> : null;
}

// One line for each later run that used the lesson: where, when, and what happened to the plan when
// the same kind of problem came up again.
function UsedList({ reuse, ctx }: { reuse: VaultReuse[]; ctx: DetailContext }) {
  if (!reuse.length) return <Nothing>{DRAWER.notUsed}</Nothing>;
  return (
    <ul className="v-reuse">
      {reuse.map((entry) => {
        const { icon: Icon } = domainGlyph(entry.domain);
        const openStep = ctx.onOpenStep;
        return (
          <li key={entry.runId}>
            <span className="v-dom">
              <Icon size={16} aria-hidden="true" />
              {situationLabel("plain", entry.domain)}
            </span>
            <When at={entry.createdAt} />
            {entry.tests.length ? (
              entry.tests.map((test) => (
                <span
                  className="v-test-line"
                  key={`${test.test_id}-${test.round}`}
                >
                  {testLabel("plain", test.test_id)}: <Outcome test={test} />
                </span>
              ))
            ) : (
              <span className="v-outcome">
                <Minus size={14} aria-hidden="true" />
                {DRAWER.looked}
              </span>
            )}
            {ctx.view?.id === entry.runId && openStep ? (
              <button
                type="button"
                className="v-pick"
                onClick={() =>
                  openStep({ screen: "battle", nodeId: null, label: "Run" })
                }
              >
                {DRAWER.openRun}
              </button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function LessonPicks({
  lessons,
  ctx,
}: {
  lessons: VaultLesson[];
  ctx: DetailContext;
}) {
  return (
    <ul className="v-picks">
      {lessons.map((lesson) => (
        <li key={lesson.id}>
          <Pick onClick={() => ctx.onSelect(lessonKey(lesson.id))}>
            <BookOpen size={14} aria-hidden="true" />
            <span>
              {lessonSentence("plain", lesson)}{" "}
              <span className="v-when">
                {[
                  situationLabel("plain", lesson.domain),
                  formatWhen(lesson.createdAt),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
          </Pick>
        </li>
      ))}
    </ul>
  );
}

export function PlainLessonBody({
  lesson,
  ctx,
}: {
  lesson: VaultLesson;
  ctx: DetailContext;
}) {
  const life = LESSON_COPY[lesson.failureClass]?.life;
  const related = (ctx.data?.observations ?? []).filter((item) =>
    lesson.observationIds.includes(item.id),
  );
  const when = formatWhen(lesson.createdAt);
  return (
    <>
      <blockquote className="v-quote">
        {lessonSentence("plain", lesson)}
      </blockquote>
      {life && (
        <p className="v-life">
          <strong>{DRAWER.inRealLife}:</strong> {life}
        </p>
      )}
      <dl className="v-facts">
        <Fact label={DRAWER.came}>
          {situationLabel("plain", lesson.domain)}
        </Fact>
        {lesson.testId && (
          <Fact label={DRAWER.provenBy}>
            <Pick
              onClick={() =>
                ctx.onSelect(chipKey(lesson.failureClass, lesson.testId))
              }
            >
              <FlaskConical size={14} aria-hidden="true" />
              {testLabel("plain", lesson.testId)}
            </Pick>
          </Fact>
        )}
        {when && <Fact label={DRAWER.provenOn}>{when}</Fact>}
        <Fact label={DRAWER.usedIn}>{usedTimes(lesson.reuse.length)}</Fact>
      </dl>
      <section>
        <h4>
          {DRAWER.usedHeading}{" "}
          <span className="v-count">{lesson.reuse.length}</span>
        </h4>
        <UsedList reuse={lesson.reuse} ctx={ctx} />
      </section>
      {related.length > 0 && (
        <AiNotes>
          <h5>
            {DRAWER.patternsHeading}{" "}
            <span className="v-count">{related.length}</span>
          </h5>
          <ul className="v-picks">
            {related.map((item) => (
              <li key={item.id}>
                <Pick onClick={() => ctx.onSelect(observationKey(item.id))}>
                  <Sparkles size={14} aria-hidden="true" />
                  {item.text}
                </Pick>
              </li>
            ))}
          </ul>
        </AiNotes>
      )}
      <TechnicalDetails>
        <LessonBody lesson={lesson} ctx={ctx} />
      </TechnicalDetails>
    </>
  );
}

export function PlainObservationBody({
  item,
  ctx,
}: {
  item: BankObservation;
  ctx: DetailContext;
}) {
  const known = new Map((ctx.data?.lessons ?? []).map((l) => [l.id, l]));
  const sources = item.source_document_ids.flatMap((id) => known.get(id) ?? []);
  return (
    <>
      <AiNotes>
        <blockquote className="v-quote">{item.text}</blockquote>
      </AiNotes>
      <dl className="v-facts">
        <Fact label={DRAWER.builtFrom}>{lessonCount(sources.length)}</Fact>
        {item.updated_at && (
          <Fact label={DRAWER.updated}>{formatWhen(item.updated_at)}</Fact>
        )}
      </dl>
      {sources.length > 0 && (
        <section>
          <h4>
            {DRAWER.lessonsHeading}{" "}
            <span className="v-count">{sources.length}</span>
          </h4>
          <LessonPicks lessons={sources} ctx={ctx} />
        </section>
      )}
      <TechnicalDetails>
        <ObservationBody item={item} ctx={ctx} />
      </TechnicalDetails>
    </>
  );
}

export function PlainTestBody({
  failureClass,
  testId,
  ctx,
}: {
  failureClass: string;
  testId: string;
  ctx: DetailContext;
}) {
  const words = wordsFor("plain").test(testId);
  const lessons = (ctx.data?.lessons ?? []).filter(
    (lesson) =>
      lesson.failureClass === failureClass && lesson.testId === testId,
  );
  const again = triedAgain(ctx.data?.lessons ?? [], failureClass, testId);
  return (
    <>
      {words.known && (
        <>
          <p className="v-explain">{words.story}</p>
          <p className="v-life">
            <strong>{DRAWER.ruleHeading}:</strong> {words.rule}
          </p>
          <p className="v-life">
            <strong>{DRAWER.inRealLife}:</strong> {words.life}
          </p>
        </>
      )}
      {lessons.length > 0 && (
        <section>
          <h4>
            {DRAWER.provedHere}{" "}
            <span className="v-count">{lessons.length}</span>
          </h4>
          <LessonPicks lessons={lessons} ctx={ctx} />
        </section>
      )}
      <section>
        <h4>
          {DRAWER.triedAgain} <span className="v-count">{again.length}</span>
        </h4>
        {again.length ? (
          <ul className="v-reuse">
            {again.map(({ entry, test }) => (
              <li key={`${entry.runId}-${test.round}`}>
                <span className="v-dom">
                  {situationLabel("plain", entry.domain)}
                </span>
                <When at={entry.createdAt} />
                <Outcome test={test} />
              </li>
            ))}
          </ul>
        ) : (
          <Nothing>{DRAWER.notAgain}</Nothing>
        )}
      </section>
      <TechnicalDetails>
        <TestBody failureClass={failureClass} testId={testId} ctx={ctx} />
      </TechnicalDetails>
    </>
  );
}

export function PlainDomainBody({
  failureClass,
  domain,
  ctx,
}: {
  failureClass: string;
  domain: string;
  ctx: DetailContext;
}) {
  const world = wordsFor("plain").world(domain);
  const lessons = (ctx.data?.lessons ?? []).filter(
    (lesson) => lesson.failureClass === failureClass,
  );
  const here = lessons.filter((lesson) => lesson.domain === domain);
  const runs = usedHere(lessons, domain);
  return (
    <>
      {world.situation && (
        <p className="v-explain">
          {world.situation} {world.analogy}
        </p>
      )}
      <section>
        <h4>
          {DRAWER.provedIn} <span className="v-count">{here.length}</span>
        </h4>
        {here.length ? (
          <LessonPicks lessons={here} ctx={ctx} />
        ) : (
          <Nothing>{DRAWER.nothingHere}</Nothing>
        )}
      </section>
      <section>
        <h4>
          {DRAWER.usedHere} <span className="v-count">{runs.length}</span>
        </h4>
        {runs.length ? (
          <ul className="v-reuse">
            {runs.map(({ entry, lessons: count }) => (
              <li key={entry.runId}>
                <When at={entry.createdAt} />
                <span className="v-outcome">
                  <BookOpen size={14} aria-hidden="true" />
                  {lessonCount(count)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <Nothing>{DRAWER.notUsedHere}</Nothing>
        )}
      </section>
      <TechnicalDetails>
        <DomainBody failureClass={failureClass} domain={domain} ctx={ctx} />
      </TechnicalDetails>
    </>
  );
}

export function PlainRuleBody({ data }: { data: VaultData | null }) {
  return (
    <>
      <p className="v-explain">{DRAWER.ruleText}</p>
      <p className="v-explain">{DRAWER.ruleMore}</p>
      <TechnicalDetails>
        <ConfigBody data={data} />
      </TechnicalDetails>
    </>
  );
}

export function PlainAboutBody({
  data,
  hindsightCalls,
}: {
  data: VaultData | null;
  // Whether the run being shown made real calls to the notebook's service (a recording keeps them).
  hindsightCalls: boolean;
}) {
  const recorded = data?.origin === "recorded";
  return (
    <>
      <section>
        <h4>{DRAWER.mapHeading}</h4>
        <ul className="v-legend">
          {DRAWER.legend.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </section>
      <ul className="v-about">
        <li>
          <ProvenanceBadge kind={recorded ? "recorded" : "live"} />
          <p>
            {recorded
              ? hindsightCalls
                ? DRAWER.recordedReal
                : DRAWER.recorded
              : DRAWER.live}
          </p>
        </li>
        <li>
          <ProvenanceBadge kind="scripted" />
          <p>{DRAWER.fixed}</p>
        </li>
        <li>
          <span className="v-badge v-badge-live">
            <BookOpen size={14} aria-hidden="true" />
            {DRAWER.provenBadge}
          </span>
          <p>{DRAWER.proven}</p>
        </li>
      </ul>
      <p className="v-explain">{hiddenLine(data?.counts.hidden ?? 0)}</p>
    </>
  );
}

export function PlainHowTo({
  kind,
  bank,
}: {
  kind: string;
  bank: string | null;
}) {
  return (
    <>
      <p className="v-explain">
        {kind === "unconfigured" ? DRAWER.needsKey : DRAWER.firstRun}
      </p>
      <TechnicalDetails>
        <HowToBody kind={kind} bank={bank} />
      </TechnicalDetails>
    </>
  );
}
