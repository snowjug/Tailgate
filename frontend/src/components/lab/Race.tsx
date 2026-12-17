import { animate, stagger } from "animejs";
import {
  ArrowRightLeft,
  Check,
  CornerDownRight,
  Flag,
  Pause,
  Play,
  RotateCcw,
  Swords,
  X,
  Bug,
} from "lucide-react";
import {
  useLayoutEffect,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  START_MS,
  STEP_MS,
  buildRace,
  laneStats,
  type Lane,
  type Race as RaceModel,
} from "../../lib/lab/race";
import { easing } from "../../motion/easing";
import { DURATION } from "../../motion/tokens";
import { usePrefersReducedMotion } from "../../session/usePrefersReducedMotion";
import type { RepetitionSequence, SequenceAttack } from "../../types";
import { Count } from "../Count";
import { Tip } from "./Tip";

const LANES: { lane: Lane; name: string }[] = [
  { lane: "off", name: "Memory OFF" },
  { lane: "on", name: "Memory ON" },
];

function Attack({ attack }: { attack: SequenceAttack }) {
  return (
    <li
      className="atk"
      data-passed={attack.passed}
      data-transferred={attack.transferred}
    >
      <span className="atk-mark" aria-hidden="true">
        {attack.passed ? <Check size={14} /> : <X size={14} />}
      </span>
      <span className="atk-id">{attack.test_id}</span>
      <span className="sr-only">
        {attack.passed ? ", held" : ", failure proved"}
        {attack.transferred ? ", transferred class" : ""}
      </span>
      {attack.transferred && (
        <ArrowRightLeft size={14} className="atk-arrow" aria-hidden="true" />
      )}
    </li>
  );
}

function Numeral({
  value,
  label,
  icon,
  hint,
}: {
  value: number;
  label: string;
  icon: "attacks" | "failures" | "transferred";
  hint: string;
}) {
  const Icon =
    icon === "attacks" ? Swords : icon === "failures" ? Bug : ArrowRightLeft;
  return (
    <li data-stat={icon}>
      <Tip text={hint}>
        <span className="lane-stat">
          <Icon size={14} aria-hidden="true" />
          <Count value={value} className="lane-stat-value" />
          <span className="lane-stat-label">{label}</span>
        </span>
      </Tip>
    </li>
  );
}

// With no race (nothing measured yet) the lanes stay as empty tracks: no numerals, no cells.
function Lanes({ race, shown }: { race: RaceModel | null; shown: number }) {
  const total = race?.columns.length ?? 0;
  const style = { "--rounds": Math.max(total, 1) } as CSSProperties;
  return (
    <div className="race-grid" style={style} data-empty={race === null}>
      {LANES.map(({ lane, name }) => {
        const now = race && laneStats(race, lane, shown);
        const end = race && laneStats(race, lane);
        return (
          <section
            key={lane}
            className="lane"
            data-lane={lane}
            aria-label={name}
          >
            <header className="lane-head">
              <h3>
                <i className="lane-dot" aria-hidden="true" />
                {name}
              </h3>
              {now && (
                <ul className="lane-stats" aria-label={`${name} totals`}>
                  <Numeral
                    icon="attacks"
                    value={now.attacks}
                    label="attacks"
                    hint="Tests this lane's Nemesis chose to run."
                  />
                  <Numeral
                    icon="failures"
                    value={now.failures}
                    label="failures proved"
                    hint="Attacks where the Verifier proved a failure."
                  />
                  <Numeral
                    icon="transferred"
                    value={now.transferred}
                    label="transferred"
                    hint="Attacks on the failure class learned in the other domain."
                  />
                </ul>
              )}
            </header>
            <div className="lane-track">
              <i
                className="lane-fill"
                aria-hidden="true"
                style={{
                  transform: `scaleX(${total ? shown / total : 0})`,
                }}
              />
              <ol className="lane-cells">
                {race?.columns.map((column, index) => (
                  <li
                    key={column.round}
                    className="cell"
                    data-column={index}
                    data-revealed={index < shown}
                    aria-label={`Round ${column.round}`}
                  >
                    <span className="cell-round" aria-hidden="true">
                      R{column.round}
                    </span>
                    {end?.firstTransfer === column.round && (
                      <span className="flag">
                        <CornerDownRight size={12} aria-hidden="true" />
                        First transfer
                      </span>
                    )}
                    <ul className="cell-attacks">
                      {column[lane].map((attack, position) => (
                        <Attack key={position} attack={attack} />
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
            </div>
          </section>
        );
      })}
    </div>
  );
}

// The hero of the screen: both arms on the same repetition, round by round in lockstep, so the
// difference between them is something you watch rather than read. It is drawn only from the
// attack sequences the server published for that repetition.
export function Race({ sequences }: { sequences: RepetitionSequence[] }) {
  const reduced = usePrefersReducedMotion();
  const [picked, setPicked] = useState(1);
  const repetition = sequences.some((entry) => entry.repetition === picked)
    ? picked
    : (sequences[0]?.repetition ?? 1);
  const sequence = sequences.find((entry) => entry.repetition === repetition);
  const race = useMemo(
    () => (sequence ? buildRace(sequence) : null),
    [sequence],
  );
  const total = race?.columns.length ?? 0;

  // A new repetition starts over; reduced motion shows the finished state at once.
  const runKey = `${repetition}|${reduced}`;
  const [run, setRun] = useState({ key: runKey, shown: 0, playing: !reduced });
  let current = run;
  if (run.key !== runKey) {
    current = { key: runKey, shown: 0, playing: !reduced };
    setRun(current);
  }
  const shown = reduced ? total : Math.min(current.shown, total);
  const finished = total > 0 && shown >= total;

  useEffect(() => {
    if (!current.playing || finished || total === 0) return;
    const timer = window.setTimeout(
      () =>
        setRun((previous) =>
          previous.key === runKey
            ? { ...previous, shown: previous.shown + 1 }
            : previous,
        ),
      shown === 0 ? START_MS : STEP_MS,
    );
    return () => window.clearTimeout(timer);
  }, [current.playing, finished, shown, total, runKey]);

  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (reduced || shown === 0) return;
    const targets = Array.from(
      root.current?.querySelectorAll<HTMLElement>(
        `[data-column="${shown - 1}"] :is(.atk, .flag)`,
      ) ?? [],
    );
    if (!targets.length) return;
    // Held at the start pose before the first paint, and handed back to the stylesheet at the end.
    const rest = () => {
      motion.revert();
      targets.forEach((node) => node.style.removeProperty("transform"));
    };
    targets.forEach((node) => {
      node.style.transform = "translateY(10px) scale(0.86)";
    });
    const motion = animate(targets, {
      translateY: [10, 0],
      scale: [0.86, 1],
      delay: stagger(70),
      duration: DURATION.base,
      ease: easing.back,
      onComplete: rest,
    });
    return rest;
  }, [shown, reduced]);

  function replay() {
    setRun({ key: runKey, shown: 0, playing: true });
  }

  if (!sequence || !race)
    return (
      <section className="lab-race glass" aria-labelledby="race-title">
        <header className="race-head">
          <h2 id="race-title">
            <Flag size={18} aria-hidden="true" />
            The race
          </h2>
        </header>
        <div className="race-scroll">
          <Lanes race={null} shown={0} />
        </div>
      </section>
    );

  return (
    <section className="lab-race glass" aria-labelledby="race-title">
      <header className="race-head">
        <h2 id="race-title">
          <Flag size={18} aria-hidden="true" />
          The race
        </h2>
        <div className="pager" role="group" aria-label="Repetition">
          {sequences.map((entry) => (
            <button
              key={entry.repetition}
              type="button"
              aria-pressed={entry.repetition === repetition}
              aria-label={`Repetition ${entry.repetition}`}
              onClick={() => setPicked(entry.repetition)}
            >
              {entry.repetition}
            </button>
          ))}
        </div>
        <span className="race-seed">Seed {race.seed}</span>
        <span className="race-round" role="status">
          {shown === 0
            ? "Ready"
            : `Round ${race.columns[shown - 1].round} of ${total}`}
        </span>
        {!reduced && (
          <div className="race-controls">
            {!finished && (
              <Tip text={current.playing ? "Pause" : "Play"}>
                <button
                  type="button"
                  className="race-button"
                  aria-label={current.playing ? "Pause" : "Play"}
                  onClick={() =>
                    setRun((previous) => ({
                      ...previous,
                      playing: !previous.playing,
                    }))
                  }
                >
                  {current.playing ? (
                    <Pause size={16} aria-hidden="true" />
                  ) : (
                    <Play size={16} aria-hidden="true" />
                  )}
                </button>
              </Tip>
            )}
            <Tip text="Replay">
              <button
                type="button"
                className="race-button"
                data-primary={finished}
                aria-label="Replay"
                onClick={replay}
              >
                <RotateCcw size={16} aria-hidden="true" />
              </button>
            </Tip>
          </div>
        )}
      </header>
      <div
        className="race-scroll"
        ref={root}
        role="region"
        aria-label="Race lanes"
        tabIndex={0}
        data-shown={shown}
        data-total={total}
      >
        <Lanes race={race} shown={shown} />
      </div>
      <ul className="race-legend" aria-hidden="true">
        <li>
          <Check size={14} /> Held
        </li>
        <li>
          <X size={14} /> Failure proved
        </li>
        <li data-kind="transferred">
          <ArrowRightLeft size={14} /> Transferred class
        </li>
      </ul>
    </section>
  );
}
