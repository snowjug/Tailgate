import {
  BookOpen,
  BookX,
  Repeat2,
  ScanLine,
  ShieldCheck,
  Swords,
  Target,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import type { StepId } from "../../lib/narrative";
import { provenancesOf, realDetail } from "../../lib/provenance";
import type { RunSession } from "../../session/useRunSession";
import { Badge } from "../Badge";
import { MemoryState } from "../memory/MemoryState";
import { worldIcons } from "./glyphs";

const STEP_ICON: Record<StepId, LucideIcon> = {
  decision: Target,
  attack: Swords,
  proof: ScanLine,
  fix: ShieldCheck,
  lesson: BookOpen,
  reuse: Repeat2,
};

// The Arena's header, shared by the scene and the graph: the story's worlds, how the run is
// labelled, how far the story has come, and the switch between the two views.
export function ArenaHead({
  run,
  extra,
  middle,
  rail = true,
}: {
  run: RunSession;
  extra?: ReactNode;
  // The playback strip, when the scene is showing: it shares the line with the chapters.
  middle?: ReactNode;
  // The six story steps; the scene says the same thing with the camera, so it leaves them out.
  rail?: boolean;
}) {
  const { view, session, steps } = run;
  return (
    <header
      className="hero-head"
      data-bare={!middle && session.chapters.length === 0}
    >
      <div className="head-left">
        <div
          className="chapter-row"
          role="group"
          aria-label={session.pair ? "The two runs" : "Story chapters"}
        >
          {session.chapters.map((entry, index) => {
            const domain =
              entry.record?.request.domain ??
              entry.decision?.domain ??
              "ecommerce";
            // A pair is one world twice: its chapters are told apart by memory, not by world.
            const [Icon] = session.pair
              ? [index === 0 ? BookX : BookOpen]
              : worldIcons(domain);
            return (
              <button
                key={entry.key}
                className="chapter-chip"
                aria-pressed={session.active === index}
                aria-label={entry.label}
                title={entry.label}
                disabled={!entry.record && !entry.starting}
                onClick={() => run.select(index)}
              >
                <Icon size={18} aria-hidden="true" />
                <span>{entry.label}</span>
              </button>
            );
          })}
        </div>
        {view &&
          provenancesOf(session.origin ?? "live", view.source).map((kind) => (
            <Badge
              key={kind}
              kind={kind}
              detail={kind === "real" ? realDetail(view) : undefined}
            />
          ))}
        {view && <MemoryState view={view} origin={session.origin ?? "live"} />}
      </div>
      {middle}
      {rail && (
        <ol className="story-rail" aria-label="Story progress">
          {steps.map((step) => {
            const Icon = STEP_ICON[step.id];
            return (
              <li
                key={step.id}
                data-state={step.state}
                data-current={step.current}
                title={`${step.label}${step.caption ? `: ${step.caption}` : ""}`}
              >
                <Icon size={16} aria-hidden="true" />
                <span className="sr-only">{step.label}</span>
              </li>
            );
          })}
        </ol>
      )}
      {extra}
    </header>
  );
}
