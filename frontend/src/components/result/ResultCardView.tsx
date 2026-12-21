import {
  CircleCheck,
  CircleX,
  Hourglass,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { useId } from "react";
import { RESULT_LABELS } from "../../copy/narrator";
import type { Words } from "../../copy/words";
import { measuresOf } from "../../copy/words";
import { listOf } from "../../narrator/narrate";
import type { ResultCard, Verdict } from "../../lib/result";
import type { RunView } from "../../lib/runView";

const VERDICT_ICON: Record<Verdict, LucideIcon> = {
  all: CircleCheck,
  most: TriangleAlert,
  work: CircleX,
  open: Hourglass,
};

export interface ResultAction {
  id: string;
  label: string;
  onClick: () => void;
  primary?: boolean;
  disabled?: string;
}

const lower = (text: string): string =>
  text.charAt(0).toLowerCase() + text.slice(1);

// The numbers and ids behind the card, for those who want them: allowed to speak in code.
function TechnicalDetails({ view, words }: { view: RunView; words: Words }) {
  return (
    <details className="result-technical" data-technical="true">
      <summary>Technical details</summary>
      <dl>
        <div>
          <dt>Run</dt>
          <dd className="mono">{view.id}</dd>
        </div>
        {view.createdAt && (
          <div>
            <dt>Date</dt>
            <dd className="mono">{view.createdAt.slice(0, 10)}</dd>
          </div>
        )}
        <div>
          <dt>World</dt>
          <dd>{words.world(view.request.domain).brand}</dd>
        </div>
        <div>
          <dt>Seed</dt>
          <dd className="mono">{view.request.seed}</dd>
        </div>
      </dl>
      <ul>
        {view.finalRegression.map((result) => (
          <li key={result.test_id}>
            <span className="mono">{result.test_id}</span>{" "}
            {result.passed ? "passes" : "fails"}
            {": "}
            {measuresOf(result)
              .map((row) => `${row.label} ${row.value}`)
              .join("; ")}
          </li>
        ))}
      </ul>
    </details>
  );
}

// The result of a run, in words a stranger can act on: a verdict with a colour, an icon and words,
// what was tried, what broke first, what the plan now includes, what still breaks, what Memory did
// and what to do next. The compact form is the Arena's; the Battle Room opens it in full.
export function ResultCardView({
  card,
  view,
  words,
  compact,
  onToggle,
  actions,
  showTried = true,
}: {
  card: ResultCard;
  view: RunView;
  words: Words;
  compact: boolean;
  onToggle?: () => void;
  actions: ResultAction[];
  // The Results screen lists every situation round by round below, so it leaves this block out.
  showTried?: boolean;
}) {
  const Icon = VERDICT_ICON[card.verdict];
  const ids = useId();
  return (
    <section
      className="verdict-card"
      aria-labelledby={`${ids}-title`}
      data-verdict={card.verdict}
      data-compact={compact}
      data-testid="result-card"
    >
      <header className="result-head">
        <span className="result-icon" aria-hidden="true">
          <Icon size={28} />
        </span>
        <div>
          <h2 id={`${ids}-title`} data-page-result>
            {card.headline}
          </h2>
          <p className="result-summary">{card.summary}</p>
          <details className="result-help">
            <summary>{RESULT_LABELS.howDecided}</summary>
            <p>{RESULT_LABELS.verdictHelp}</p>
          </details>
        </div>
      </header>

      {card.firstBroke && (
        <section className="result-block" data-block="first">
          <h3>{RESULT_LABELS.firstBroke}</h3>
          <p>
            <strong>{card.firstBroke.title}.</strong> {card.firstBroke.text}
          </p>
          {!compact && (
            <p className="result-life">
              {RESULT_LABELS.inRealLife}: {lower(card.firstBroke.life)}{" "}
              <span className="result-tag">({RESULT_LABELS.example})</span>
            </p>
          )}
        </section>
      )}

      {!compact && (
        <>
          {showTried && card.tried.situations > 0 && (
            <section className="result-block" data-block="tried">
              <h3>{RESULT_LABELS.tried}</h3>
              <p>{listOf(card.tried.titles)}.</p>
            </section>
          )}
          <section className="result-block" data-block="fixed">
            <h3>{RESULT_LABELS.fixed}</h3>
            {card.protections.length === 0 ? (
              <p>{RESULT_LABELS.noProtections}</p>
            ) : (
              <>
                <ul className="result-chips">
                  {card.protections.map((item) => (
                    <li key={item.id} title={item.does}>
                      {item.name}
                    </li>
                  ))}
                </ul>
                <details className="result-more">
                  <summary>{RESULT_LABELS.eachDoes}</summary>
                  <ul className="result-list">
                    {card.protections.map((item) => (
                      <li key={item.id}>
                        <strong>{item.name}.</strong> {item.does}
                      </li>
                    ))}
                  </ul>
                </details>
                <p className="result-note">{RESULT_LABELS.fixedNote}</p>
              </>
            )}
          </section>
          <section className="result-block" data-block="still">
            <h3>{RESULT_LABELS.stillBreaks}</h3>
            {card.stillBreaks.length === 0 ? (
              <p>{RESULT_LABELS.nothingBreaks}</p>
            ) : (
              <ul className="result-list">
                {card.stillBreaks.map((item) => (
                  <li key={item.id}>
                    <strong>{item.title}.</strong> {item.text}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="result-block" data-block="untried">
            <h3>{RESULT_LABELS.notTried}</h3>
            <p>
              {card.notTried.length === 0
                ? RESULT_LABELS.everyTried
                : `${listOf(card.notTried)}.`}
            </p>
          </section>
        </>
      )}

      <section className="result-block" data-block="learned">
        <h3>{RESULT_LABELS.learned}</h3>
        <p>{card.learned}</p>
      </section>

      {!compact && (
        <section className="result-block" data-block="limits">
          <h3>{RESULT_LABELS.limits}</h3>
          <p>{card.limits}</p>
        </section>
      )}

      {onToggle && (
        <button
          type="button"
          className="link-button result-toggle"
          aria-expanded={!compact}
          onClick={onToggle}
        >
          {compact ? RESULT_LABELS.moreOpen : RESULT_LABELS.moreClose}
        </button>
      )}

      {words.view === "plain" && (
        <p className="result-next" id={`${ids}-next`}>
          {RESULT_LABELS.nextSteps}
        </p>
      )}
      <div
        className="result-actions"
        role="group"
        aria-label={
          words.view === "plain" ? undefined : RESULT_LABELS.nextSteps
        }
        aria-labelledby={words.view === "plain" ? `${ids}-next` : undefined}
      >
        {actions.map((action) => (
          <button
            key={action.id}
            type="button"
            className={action.primary ? "primary compact" : "secondary compact"}
            disabled={Boolean(action.disabled)}
            title={action.disabled}
            onClick={action.onClick}
          >
            {action.label}
          </button>
        ))}
      </div>

      {!compact && <TechnicalDetails view={view} words={words} />}
    </section>
  );
}
