import {
  BrainCircuit,
  CircleSlash,
  Equal,
  FlaskConical,
  LockKeyhole,
  Scale,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { isIncomplete, protocolTag } from "../../lib/evidence";
import {
  preregistrationTip,
  verdictSegments,
  type Segment,
} from "../../lib/lab/verdict";
import { STATIC } from "../../static";
import type { BenchmarkEntry, Outcome } from "../../types";
import { StateBadge } from "./StateBadge";
import { Tip } from "./Tip";

const MARK: Record<Outcome, LucideIcon> = {
  better: TrendingUp,
  equal: Equal,
  worse: TrendingDown,
  unmeasurable: CircleSlash,
};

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

function Pill({ segment }: { segment: Segment }) {
  const Mark = MARK[segment.outcome];
  return (
    <Tip
      text={`${segment.title}. Memory OFF ${segment.off.text}, ON ${segment.on.text}.`}
      focusable
      label={segment.title}
    >
      <span className="seg" data-tone={segment.tone}>
        <span className="seg-top">
          <span className="seg-label">{segment.label}</span>
          <Mark size={16} aria-hidden="true" />
        </span>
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

// The server's headline, word for word, and one pill per registered metric. The headline is never
// retyped or recomputed here, and its chip carries no colour: it must not read as good or bad.
export function Verdict({ entry }: { entry: BenchmarkEntry }) {
  const { analysis, manifest } = entry;
  if (entry.state === "invalid" || !manifest)
    return (
      <section className="lab-verdict" aria-label="Verdict">
        <div className="verdict-row">
          <StateBadge state="invalid" pairs={null} target={null} />
          <span className="verdict-chip" data-empty="true">
            <TriangleAlert size={18} aria-hidden="true" />
            <span>{entry.reason ?? "This record failed validation."}</span>
          </span>
        </div>
      </section>
    );
  const verdict = analysis?.verdict;
  const incomplete = isIncomplete(entry.state);
  return (
    <section className="lab-verdict" aria-label="Verdict">
      <div className="verdict-row">
        {incomplete && (
          <StateBadge
            state={entry.state}
            pairs={analysis?.pairs ?? 0}
            target={analysis?.target ?? manifest.request.repetitions}
            word
          />
        )}
        {verdict ? (
          <Tip text={`${verdict.detail}. Descriptive, small sample.`} focusable>
            <span className="verdict-chip">
              <Scale size={18} aria-hidden="true" />
              <strong>{verdict.headline}</strong>
            </span>
          </Tip>
        ) : (
          <span className="verdict-chip" data-empty="true">
            <Scale size={18} aria-hidden="true" />
            <span>No pair measured yet</span>
          </span>
        )}
        <div className="verdict-badges">
          <Tip
            text="A real language model on the deterministic Verifier."
            focusable
            label="Real model"
          >
            <span className="lab-badge" data-kind="real">
              <BrainCircuit size={14} aria-hidden="true" />
            </span>
          </Tip>
          {manifest.provenance && (
            <Tip
              text={preregistrationTip(
                manifest.provenance.preregistration_sha256,
                STATIC,
              )}
              focusable
              label={`${protocolTag(manifest)}, pre-registered`}
            >
              <span className="lab-badge" data-kind="prereg">
                <LockKeyhole size={14} aria-hidden="true" />
              </span>
            </Tip>
          )}
          {analysis && !incomplete && (
            <Tip
              text="Descriptive, small sample: signs and counts per repetition, not significance."
              focusable
              label={`${analysis.pairs} pairs. Descriptive, small sample.`}
            >
              <span className="lab-badge" data-kind="sample">
                <FlaskConical size={14} aria-hidden="true" />
                {analysis.pairs}
              </span>
            </Tip>
          )}
        </div>
      </div>
      {analysis && (
        <ul className="verdict-strip" aria-label="Outcome of each metric">
          {verdictSegments(analysis.metrics).map((segment) => (
            <li key={segment.key}>
              <Pill segment={segment} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
