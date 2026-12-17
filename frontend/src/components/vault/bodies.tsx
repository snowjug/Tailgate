import {
  BookOpen,
  CircleCheck,
  CircleX,
  Database,
  FlaskConical,
  Link2Off,
  Lock,
  Minus,
  Sparkles,
  Timer,
} from "lucide-react";
import type { ReactNode } from "react";
import type { VaultData, VaultLesson, VaultReuse } from "../../lib/bank";
import { chipKey, lessonKey, observationKey } from "../../lib/constellation";
import {
  formatClock,
  formatLatency,
  formatWhen,
  shortId,
} from "../../lib/format";
import { classGlyph, domainGlyph } from "../../lib/glyphs";
import { resolveStep, type OpRow } from "../../lib/memoryOps";
import type { BankObservation, ReusedTest } from "../../types";
import { CopyButton } from "./CopyButton";
import { ProvenanceBadge } from "./ProvenanceBadge";
import type { DetailContext } from "./details";

export function DomainChip({ domain }: { domain: string }) {
  const { icon: Icon, label } = domainGlyph(domain);
  return (
    <span className="chip">
      <Icon size={14} aria-hidden="true" />
      {label}
    </span>
  );
}

export function ClassChip({ failureClass }: { failureClass: string }) {
  const { icon: Icon, label } = classGlyph(failureClass);
  return (
    <span className="chip violet">
      <Icon size={14} aria-hidden="true" />
      {label}
    </span>
  );
}

export function Fact({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="v-fact">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export function IdLine({ value, label }: { value: string; label: string }) {
  return (
    <span className="v-id">
      <code>{value}</code>
      <CopyButton value={value} label={label} />
    </span>
  );
}

export function Outcome({ test }: { test: ReusedTest }) {
  if (!test.failed)
    return (
      <span className="v-outcome v-tone-emerald">
        <CircleCheck size={14} aria-hidden="true" />
        Passed
      </span>
    );
  return test.fixed ? (
    <span className="v-outcome v-tone-emerald">
      <CircleCheck size={14} aria-hidden="true" />
      Failed, then fixed
    </span>
  ) : (
    <span className="v-outcome v-tone-rose">
      <CircleX size={14} aria-hidden="true" />
      Failed
    </span>
  );
}

export function Pick({
  onClick,
  children,
}: {
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" className="v-pick" onClick={onClick}>
      {children}
    </button>
  );
}

export function RunLine({
  runId,
  when,
  ctx,
}: {
  runId: string;
  when?: string | null;
  ctx: DetailContext;
}) {
  const current = ctx.view?.id === runId;
  const openStep = ctx.onOpenStep;
  return (
    <span className="v-id">
      <code>{shortId(runId)}</code>
      {when ? <span className="v-when">{formatWhen(when)}</span> : null}
      {current && openStep ? (
        <button
          type="button"
          className="v-pick"
          onClick={() =>
            openStep({ screen: "battle", nodeId: null, label: "Run" })
          }
        >
          Open run
        </button>
      ) : null}
    </span>
  );
}

export function ReuseList({
  reuse,
  ctx,
}: {
  reuse: VaultReuse[];
  ctx: DetailContext;
}) {
  if (!reuse.length)
    return (
      <p className="v-none">
        <Link2Off size={16} aria-hidden="true" />
        Not reused yet
      </p>
    );
  return (
    <ul className="v-reuse">
      {reuse.map((entry) => {
        const { icon: Icon, label } = domainGlyph(entry.domain);
        return (
          <li key={entry.runId}>
            <span className="v-dom">
              <Icon size={16} aria-hidden="true" />
              {label}
            </span>
            <RunLine runId={entry.runId} when={entry.createdAt} ctx={ctx} />
            {entry.tests.length ? (
              entry.tests.map((test) => (
                <span
                  className="v-test-line"
                  key={`${test.test_id}-${test.round}`}
                >
                  <code>{test.test_id}</code>
                  <Outcome test={test} />
                </span>
              ))
            ) : (
              <span className="v-outcome">
                <Minus size={14} aria-hidden="true" />
                Recalled only
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function LessonBody({
  lesson,
  ctx,
}: {
  lesson: VaultLesson;
  ctx: DetailContext;
}) {
  const related = (ctx.data?.observations ?? []).filter((item) =>
    lesson.observationIds.includes(item.id),
  );
  return (
    <>
      <blockquote className="v-quote">{lesson.text}</blockquote>
      <div className="chips">
        <DomainChip domain={lesson.domain} />
        <ClassChip failureClass={lesson.failureClass} />
        {lesson.tags.map((tag) => (
          <span className="chip" key={tag}>
            {tag}
          </span>
        ))}
      </div>
      <dl className="v-facts">
        <Fact label="Document">
          <IdLine value={lesson.id} label="Copy document id" />
        </Fact>
        {lesson.seed !== null && (
          <Fact label="Seed">
            <code>{lesson.seed}</code>
          </Fact>
        )}
        {lesson.testId && (
          <Fact label="Test">
            <Pick
              onClick={() =>
                ctx.onSelect(chipKey(lesson.failureClass, lesson.testId))
              }
            >
              <FlaskConical size={14} aria-hidden="true" />
              <code>{lesson.testId}</code>
            </Pick>
          </Fact>
        )}
        {lesson.runId && (
          <Fact label="Run">
            <RunLine runId={lesson.runId} ctx={ctx} />
          </Fact>
        )}
        {lesson.createdAt && (
          <Fact label="Retained">{formatWhen(lesson.createdAt)}</Fact>
        )}
      </dl>
      <section>
        <h4>
          Reused by <span className="v-count">{lesson.reuse.length}</span>
        </h4>
        <ReuseList reuse={lesson.reuse} ctx={ctx} />
      </section>
      {related.length > 0 && (
        <section>
          <h4>
            Observations <span className="v-count">{related.length}</span>
          </h4>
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
        </section>
      )}
      {lesson.facts.length > 0 && (
        <details className="v-more">
          <summary>
            Facts <span className="v-count">{lesson.facts.length}</span>
          </summary>
          <ul>
            {lesson.facts.map((fact) => (
              <li key={fact.id}>{fact.text}</li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

export function ObservationBody({
  item,
  ctx,
}: {
  item: BankObservation;
  ctx: DetailContext;
}) {
  const lessons = new Map((ctx.data?.lessons ?? []).map((l) => [l.id, l]));
  return (
    <>
      <blockquote className="v-quote">{item.text}</blockquote>
      <div className="chips">
        <span className="chip cyan">
          <Sparkles size={14} aria-hidden="true" />
          Consolidated by Hindsight
        </span>
        {item.tags.map((tag) => (
          <span className="chip" key={tag}>
            {tag}
          </span>
        ))}
      </div>
      <dl className="v-facts">
        <Fact label="Proof">{item.proof_count}</Fact>
        <Fact label="Facts">{item.source_facts}</Fact>
        {item.updated_at && (
          <Fact label="Updated">{formatWhen(item.updated_at)}</Fact>
        )}
        <Fact label="Id">
          <IdLine value={item.id} label="Copy observation id" />
        </Fact>
      </dl>
      <section>
        <h4>
          Sources{" "}
          <span className="v-count">{item.source_document_ids.length}</span>
        </h4>
        <ul className="v-picks">
          {item.source_document_ids.map((id) => {
            const lesson = lessons.get(id);
            return (
              <li key={id}>
                {lesson ? (
                  <Pick onClick={() => ctx.onSelect(lessonKey(id))}>
                    <BookOpen size={14} aria-hidden="true" />
                    <code>{id}</code>
                  </Pick>
                ) : (
                  <code>{id}</code>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}

export function TestBody({
  failureClass,
  testId,
  ctx,
}: {
  failureClass: string;
  testId: string;
  ctx: DetailContext;
}) {
  const lessons = (ctx.data?.lessons ?? []).filter(
    (lesson) =>
      lesson.failureClass === failureClass && lesson.testId === testId,
  );
  const again = (ctx.data?.lessons ?? [])
    .filter((lesson) => lesson.failureClass === failureClass)
    .flatMap((lesson) =>
      lesson.reuse.flatMap((entry) =>
        entry.tests
          .filter((test) => test.test_id === testId)
          .map((test) => ({ entry, test })),
      ),
    );
  const domain = lessons[0]?.domain ?? again[0]?.entry.domain ?? "";
  return (
    <>
      <div className="chips">
        {domain && <DomainChip domain={domain} />}
        <ClassChip failureClass={failureClass} />
      </div>
      <dl className="v-facts">
        <Fact label="Test">
          <IdLine value={testId} label="Copy test id" />
        </Fact>
      </dl>
      {lessons.length > 0 && (
        <section>
          <h4>
            Verified lessons <span className="v-count">{lessons.length}</span>
          </h4>
          <ul className="v-picks">
            {lessons.map((lesson) => (
              <li key={lesson.id}>
                <Pick onClick={() => ctx.onSelect(lessonKey(lesson.id))}>
                  <BookOpen size={14} aria-hidden="true" />
                  {lesson.text}
                </Pick>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <h4>
          Run again <span className="v-count">{again.length}</span>
        </h4>
        {again.length ? (
          <ul className="v-reuse">
            {again.map(({ entry, test }) => (
              <li key={`${entry.runId}-${test.round}`}>
                <RunLine runId={entry.runId} when={entry.createdAt} ctx={ctx} />
                <Outcome test={test} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="v-none">
            <Link2Off size={16} aria-hidden="true" />
            Not run again yet
          </p>
        )}
      </section>
    </>
  );
}

export function DomainBody({
  failureClass,
  domain,
  ctx,
}: {
  failureClass: string;
  domain: string;
  ctx: DetailContext;
}) {
  const lessons = (ctx.data?.lessons ?? []).filter(
    (lesson) => lesson.failureClass === failureClass,
  );
  const here = lessons.filter((lesson) => lesson.domain === domain);
  const runs = new Map<string, { entry: VaultReuse; lessons: number }>();
  for (const lesson of lessons)
    for (const entry of lesson.reuse)
      if (entry.domain === domain) {
        const known = runs.get(entry.runId);
        runs.set(entry.runId, { entry, lessons: (known?.lessons ?? 0) + 1 });
      }
  return (
    <>
      <div className="chips">
        <DomainChip domain={domain} />
        <ClassChip failureClass={failureClass} />
      </div>
      <section>
        <h4>
          Verified here <span className="v-count">{here.length}</span>
        </h4>
        {here.length ? (
          <ul className="v-picks">
            {here.map((lesson) => (
              <li key={lesson.id}>
                <Pick onClick={() => ctx.onSelect(lessonKey(lesson.id))}>
                  <BookOpen size={14} aria-hidden="true" />
                  {lesson.text}
                </Pick>
              </li>
            ))}
          </ul>
        ) : (
          <p className="v-none">
            <Link2Off size={16} aria-hidden="true" />
            Nothing verified here
          </p>
        )}
      </section>
      <section>
        <h4>
          Recalled here <span className="v-count">{runs.size}</span>
        </h4>
        {runs.size ? (
          <ul className="v-reuse">
            {[...runs.values()].map(({ entry, lessons: count }) => (
              <li key={entry.runId}>
                <RunLine runId={entry.runId} when={entry.createdAt} ctx={ctx} />
                <span className="v-outcome">
                  <BookOpen size={14} aria-hidden="true" />
                  {count} {count === 1 ? "lesson" : "lessons"}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="v-none">
            <Link2Off size={16} aria-hidden="true" />
            Not recalled here
          </p>
        )}
      </section>
    </>
  );
}

export function Mission({
  label,
  text,
}: {
  label: string;
  text: string | null;
}) {
  return (
    <section>
      <h4>{label}</h4>
      {text ? (
        <p className="v-config">{text}</p>
      ) : (
        <p className="v-none">
          <Minus size={16} aria-hidden="true" />
          Not set
        </p>
      )}
    </section>
  );
}

export function ConfigBody({ data }: { data: VaultData | null }) {
  const directives = data?.directives ?? [];
  const settings = data?.settings;
  return (
    <>
      <section>
        <h4>
          Directives <span className="v-count">{directives.length}</span>
        </h4>
        {directives.length ? (
          directives.map((directive) => (
            <article className="v-directive" key={directive.id}>
              <header>
                <Lock size={16} aria-hidden="true" />
                <code>{directive.name}</code>
                <span className="chip violet">
                  Priority {directive.priority}
                </span>
                {!directive.is_active && <span className="chip rose">Off</span>}
              </header>
              <p className="v-config">{directive.content}</p>
            </article>
          ))
        ) : (
          <p className="v-none">
            <Minus size={16} aria-hidden="true" />
            None yet
          </p>
        )}
      </section>
      <Mission label="Reflect mission" text={data?.missions?.reflect ?? null} />
      <Mission label="Retain mission" text={data?.missions?.retain ?? null} />
      <Mission
        label="Observation mission"
        text={data?.missions?.observations ?? null}
      />
      {settings && (
        <div className="chips">
          {settings.observations_enabled !== null && (
            <span className="chip cyan">
              Observations {settings.observations_enabled ? "on" : "off"}
            </span>
          )}
          {settings.skepticism !== null && (
            <span className="chip">Skepticism {settings.skepticism}</span>
          )}
          {settings.literalism !== null && (
            <span className="chip">Literalism {settings.literalism}</span>
          )}
          {settings.empathy !== null && (
            <span className="chip">Empathy {settings.empathy}</span>
          )}
        </div>
      )}
    </>
  );
}

export function OpBody({ row, ctx }: { row: OpRow; ctx: DetailContext }) {
  const target = resolveStep(row.link, ctx.view);
  const openStep = ctx.onOpenStep;
  const scripted = row.source === "scripted";
  return (
    <>
      <div className="chips">
        <ProvenanceBadge kind={scripted ? "scripted" : "live"} />
        <span className={`chip ${row.ok ? "added" : "rose"}`}>
          {row.ok ? (
            <CircleCheck size={14} aria-hidden="true" />
          ) : (
            <CircleX size={14} aria-hidden="true" />
          )}
          {row.ok ? "OK" : (row.error ?? "Failed")}
        </span>
      </div>
      <p className="v-big">
        <Timer size={20} aria-hidden="true" />
        {scripted ? "No call" : formatLatency(row.latencyMs)}
      </p>
      <dl className="v-facts">
        <Fact label="Bank">
          <code>{row.bank}</code>
        </Fact>
        <Fact label="Time">
          {formatClock(row.at)} · {formatWhen(row.at).split(",")[0]}
        </Fact>
        {row.results !== null && <Fact label="Results">{row.results}</Fact>}
        {row.tags.length > 0 && (
          <Fact label="Tags">
            <span className="chips">
              {row.tags.map((tag) => (
                <span className="chip" key={tag}>
                  {tag}
                </span>
              ))}
            </span>
          </Fact>
        )}
        {row.documentIds.length > 0 && (
          <Fact label="Documents">
            <ul className="v-ids">
              {row.documentIds.map((id) => (
                <li key={id}>
                  <IdLine value={id} label="Copy document id" />
                </li>
              ))}
            </ul>
          </Fact>
        )}
        {row.query && <Fact label="Query">{row.query}</Fact>}
        {row.detail && <Fact label="Detail">{row.detail}</Fact>}
      </dl>
      {row.link?.step === "setup" && (
        <p className="v-none">
          <Database size={16} aria-hidden="true" />
          Bank setup
        </p>
      )}
      {target && openStep && (
        <button
          type="button"
          className="primary"
          onClick={() => openStep(target)}
        >
          Open {target.label}
        </button>
      )}
    </>
  );
}

export function ReadsBody({ data }: { data: VaultData | null }) {
  const reads = data?.reads ?? [];
  return (
    <>
      <p className="v-big">
        <Timer size={20} aria-hidden="true" />
        {data?.fetchedMs != null ? formatLatency(data.fetchedMs) : "-"}
      </p>
      <ul className="v-reuse">
        {reads.map((read, index) => (
          <li key={`${read.at}-${index}`}>
            <span className="v-dom">
              <Database size={16} aria-hidden="true" />
              {read.detail}
            </span>
            <span className="v-outcome">{formatLatency(read.latency_ms)}</span>
          </li>
        ))}
      </ul>
      <dl className="v-facts">
        {data?.runsExamined != null && (
          <Fact label="Runs checked">{data.runsExamined}</Fact>
        )}
        <Fact label="Hidden">{data?.counts.hidden ?? 0}</Fact>
        {data?.truncated && <Fact label="Cut short">Yes</Fact>}
      </dl>
    </>
  );
}

export function AboutBody({
  data,
  hindsightCalls,
}: {
  data: VaultData | null;
  // Whether the run being shown made real Hindsight calls (a recording keeps what they measured).
  hindsightCalls: boolean;
}) {
  const recorded = data?.origin === "recorded";
  return (
    <>
      <ul className="v-about">
        <li>
          <ProvenanceBadge kind={recorded ? "recorded" : "live"} />
          <p>
            {recorded
              ? hindsightCalls
                ? "A saved run, replayed here. Its Hindsight calls were real when it was recorded; none are made now."
                : "A saved run, replayed here. Nothing is queried now."
              : "Read from the real Hindsight bank when this page opened."}
          </p>
        </li>
        <li>
          <ProvenanceBadge kind="scripted" />
          <p>A scripted fixture made no Hindsight call.</p>
        </li>
        <li>
          <span className="v-badge v-badge-live">
            <BookOpen size={14} aria-hidden="true" />
            Verified
          </span>
          <p>
            Only lessons the Verifier executed are shown. Anything else in the
            bank is counted, never displayed.
          </p>
        </li>
      </ul>
      <dl className="v-facts">
        <Fact label="Hidden">{data?.counts.hidden ?? 0}</Fact>
        {data?.counts.facts ? (
          <Fact label="Facts">{data.counts.facts}</Fact>
        ) : null}
      </dl>
    </>
  );
}

export function HowToBody({
  kind,
  bank,
}: {
  kind: string;
  bank: string | null;
}) {
  return kind === "unconfigured" ? (
    <p className="v-config">
      Copy <code>.env.example</code> to <code>.env</code>, set{" "}
      <code>HINDSIGHT_API_URL</code> and <code>HINDSIGHT_API_KEY</code>, then
      restart the backend.
    </p>
  ) : (
    <p className="v-config">
      The first Memory ON run creates the bank <code>{bank ?? ""}</code>.
    </p>
  );
}
