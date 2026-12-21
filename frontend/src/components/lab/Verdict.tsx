import {
  BrainCircuit,
  FlaskConical,
  LockKeyhole,
  Scale,
  TriangleAlert,
} from "lucide-react";
import { LAB } from "../../copy/lab";
import { fill } from "../../copy/template";
import { badgeWords } from "../../copy/ui";
import { useView, type ViewMode } from "../../copy/view";
import { isIncomplete, protocolTag } from "../../lib/evidence";
import {
  preregistrationTip,
  verdictSegments,
  type Segment,
} from "../../lib/lab/verdict";
import { STATIC } from "../../static";
import type { BenchmarkEntry } from "../../types";
import { OUTCOME_ICON } from "./icons";
import { StateBadge } from "./StateBadge";
import { Tip } from "./Tip";

// A bar is only its length: the numbers it stands for are in the tooltip and in the plots below,
// so the tile stays a few words.
function Bar({ arm, share }: { arm: "off" | "on"; share: number | null }) {
  return (
    <span className="seg-bar" data-arm={arm} aria-hidden="true">
      <span className="seg-track">
        {share !== null && (
          <i style={{ width: `${Math.max(share * 100, 2)}%` }} />
        )}
      </span>
    </span>
  );
}

// A metric that was not compared has no means to draw: each arm says how many repetitions
// finished, in its own colour.
function Finished({ arm, text }: { arm: "off" | "on"; text: string }) {
  return (
    <span className="seg-finished" data-arm={arm}>
      {text}
    </span>
  );
}

function Pill({ segment, view }: { segment: Segment; view: ViewMode }) {
  const Mark = OUTCOME_ICON[segment.outcome];
  const words = LAB[view].verdict;
  const plain = view === "plain";
  const tip = fill(words.tileTip, {
    title: segment.title,
    off: segment.off.text,
    on: segment.on.text,
  });
  return (
    <Tip
      text={
        plain ? (
          <>
            <span className="tip-line">{tip}</span>
            <span className="tip-line" data-technical="true">
              {fill(words.technicalName, { name: segment.technical })}
            </span>
          </>
        ) : (
          tip
        )
      }
      focusable
      label={segment.title}
    >
      <span className="seg" data-tone={segment.tone}>
        <span className="seg-top">
          <span className="seg-label">{segment.label}</span>
          <Mark size={16} aria-hidden="true" />
        </span>
        {plain && <span className="seg-word">{segment.word}</span>}
        {segment.outcome === "unmeasurable" ? (
          <>
            <Finished arm="off" text={segment.off.finished} />
            <Finished arm="on" text={segment.on.finished} />
          </>
        ) : (
          <>
            <Bar arm="off" share={segment.off.share} />
            <Bar arm="on" share={segment.on.share} />
          </>
        )}
      </span>
    </Tip>
  );
}

// The honesty badges: a real AI played, the plan was written before the measuring, and how many
// tries there are. In the Plain view each says its words; the Technical view keeps them as icons.
function Badges({
  entry,
  view,
  incomplete,
}: {
  entry: BenchmarkEntry;
  view: ViewMode;
  incomplete: boolean;
}) {
  const { analysis, manifest } = entry;
  const words = LAB[view].verdict;
  const plain = view === "plain";
  const real = badgeWords(view, "real");
  const prereg = manifest?.provenance
    ? preregistrationTip(
        manifest.provenance.preregistration_sha256,
        STATIC,
        view,
      )
    : null;
  return (
    <div className="verdict-badges">
      <Tip text={real.sentence} focusable label={real.label}>
        <span className="lab-badge" data-kind="real">
          <BrainCircuit size={14} aria-hidden="true" />
          {plain && real.label}
        </span>
      </Tip>
      {manifest?.provenance && prereg !== null && (
        <Tip
          text={
            plain ? (
              <>
                <span className="tip-line">{prereg}</span>
                <span className="tip-line" data-technical="true">
                  SHA-256{" "}
                  {manifest.provenance.preregistration_sha256.slice(0, 12)}…
                </span>
              </>
            ) : (
              prereg
            )
          }
          focusable
          label={
            plain
              ? words.prereg.word
              : fill(words.prereg.label, { tag: protocolTag(manifest) })
          }
        >
          <span className="lab-badge" data-kind="prereg">
            <LockKeyhole size={14} aria-hidden="true" />
            {plain && words.prereg.word}
          </span>
        </Tip>
      )}
      {analysis && !incomplete && (
        <Tip
          text={words.sample.tip}
          focusable
          label={fill(words.sample.label, { pairs: analysis.pairs })}
        >
          <span className="lab-badge" data-kind="sample">
            <FlaskConical size={14} aria-hidden="true" />
            {plain
              ? fill(words.sample.word, { pairs: analysis.pairs })
              : analysis.pairs}
          </span>
        </Tip>
      )}
    </div>
  );
}

// The server's headline, word for word, and one pill per registered metric. The headline is never
// retyped or recomputed here, and its chip carries no colour: it must not read as good or bad. The
// Plain view says the answer in the card above and keeps the headline there, as a technical detail;
// what stays here is the strip of tiles, named in plain words.
export function Verdict({ entry }: { entry: BenchmarkEntry }) {
  const view = useView();
  const words = LAB[view].verdict;
  const plain = view === "plain";
  const { analysis, manifest } = entry;
  if (entry.state === "invalid" || !manifest) {
    if (plain) return null;
    return (
      <section className="lab-verdict" aria-label={words.region}>
        <div className="verdict-row">
          <StateBadge state="invalid" pairs={null} target={null} />
          <span className="verdict-chip" data-empty="true">
            <TriangleAlert size={18} aria-hidden="true" />
            <span>{entry.reason ?? words.invalid}</span>
          </span>
        </div>
      </section>
    );
  }
  if (plain && !analysis) return null;
  const verdict = analysis?.verdict;
  const incomplete = isIncomplete(entry.state);
  return (
    <section className="lab-verdict" aria-label={words.region}>
      {plain && (
        <div className="lab-section-head">
          <h2>{words.heading}</h2>
          <p>{words.caption}</p>
        </div>
      )}
      <div className="verdict-row">
        {incomplete && (
          <StateBadge
            state={entry.state}
            pairs={analysis?.pairs ?? 0}
            target={analysis?.target ?? manifest.request.repetitions}
            word
          />
        )}
        {!plain &&
          (verdict ? (
            <Tip
              text={fill(words.chipTip, { detail: verdict.detail })}
              focusable
            >
              <span className="verdict-chip">
                <Scale size={18} aria-hidden="true" />
                <strong>{verdict.headline}</strong>
              </span>
            </Tip>
          ) : (
            <span className="verdict-chip" data-empty="true">
              <Scale size={18} aria-hidden="true" />
              <span>{words.empty}</span>
            </span>
          ))}
        <Badges entry={entry} view={view} incomplete={incomplete} />
      </div>
      {analysis && (
        <ul className="verdict-strip" aria-label={words.strip}>
          {verdictSegments(analysis.metrics, view).map((segment) => (
            <li key={segment.key}>
              <Pill segment={segment} view={view} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
