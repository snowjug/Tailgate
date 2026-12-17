import { animate, stagger } from "animejs";
import {
  ArrowRightLeft,
  Bug,
  Check,
  CornerDownRight,
  Flag,
  Pause,
  Play,
  RotateCcw,
  Swords,
  X,
} from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  HOLD_MS,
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

const LANES: { lane: Lane; word: string; name: string }[] = [
  { lane: "off", word: "OFF", name: "Memory OFF" },
  { lane: "on", word: "ON", name: "Memory ON" },
];

// A test id, with what happened to it in the accessible name instead of in more words.
function Attack({ attack }: { attack: SequenceAttack }) {
  return (
    <li
      className="atk"
      data-passed={attack.passed}
      data-transferred={attack.transferred}
      aria-label={`${attack.test_id}: ${attack.passed ? "held" : "failure proved"}${
        attack.transferred ? ", transferred class" : ""
      }`}
    >
      <span className="atk-mark" aria-hidden="true">
        {attack.passed ? <Check size={14} /> : <X size={14} />}
      </span>
      <span className="atk-id">{attack.test_id}</span>
      {attack.transferred && (
        <ArrowRightLeft size={14} className="atk-arrow" aria-hidden="true" />
      )}
    </li>
  );
}

const STATS = {
  attacks: {
    Icon: Swords,
    label: "attacks",
    hint: "Tests this lane chose to run.",
  },
  failures: {
    Icon: Bug,
    label: "failures proved",
    hint: "Attacks where the Verifier proved a failure.",
  },
  transferred: {
    Icon: ArrowRightLeft,
    label: "transferred",
    hint: "Attacks on the failure class learned in the other domain.",
  },
} as const;

function Numeral({ stat, value }: { stat: keyof typeof STATS; value: number }) {
  const { Icon, label, hint } = STATS[stat];
  return (
    <li data-stat={stat}>
      <Tip text={`${label}: ${hint}`} label={`${value} ${label}`} focusable>
        <span className="lane-stat">
          <Icon size={14} aria-hidden="true" />
          <Count value={value} className="lane-stat-value" />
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
      {LANES.map(({ lane, word, name }) => {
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
                {word}
              </h3>
              {now && (
                <ul className="lane-stats" aria-label={`${name} totals`}>
                  <Numeral stat="attacks" value={now.attacks} />
                  <Numeral stat="failures" value={now.failures} />
                  <Numeral stat="transferred" value={now.transferred} />
                </ul>
              )}
            </header>
            <div className="lane-track">
              <i className="lane-fill" aria-hidden="true" />
              <i
                className="lane-progress"
                aria-hidden="true"
                style={{ transform: `scaleX(${total ? shown / total : 0})` }}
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
                      {lane === "off" ? column.round : ""}
                    </span>
                    {end?.firstTransfer === column.round && (
                      <Tip
                        className="flag"
                        text="First transfer: the first round that attacked the failure class learned in the other domain."
                        label="First transfer"
                      >
                        <CornerDownRight size={12} aria-hidden="true" />
                      </Tip>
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
// attack sequences the server published for that repetition, and it runs again after a pause
// until it is paused (reduced motion shows the finished race and nothing else).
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

  useEffect(() => {
    if (!current.playing || total === 0) return;
    const done = shown >= total;
    const timer = window.setTimeout(
      () =>
        setRun((previous) =>
          previous.key === runKey
            ? { ...previous, shown: done ? 0 : previous.shown + 1 }
            : previous,
        ),
      shown === 0 ? START_MS : done ? HOLD_MS : STEP_MS,
    );
    return () => window.clearTimeout(timer);
  }, [current.playing, shown, total, runKey]);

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
      <section className="lab-race glass" aria-label="The race">
        <div className="race-scroll">
          <Lanes race={null} shown={0} />
        </div>
      </section>
    );

  return (
    <section className="lab-race glass" aria-label="The race">
      <header className="race-head">
        <Flag size={18} className="race-flag" aria-hidden="true" />
        <div className="pager" role="group" aria-label="Repetition">
          {sequences.map((entry) => (
            <Tip
              key={entry.repetition}
              text={`Repetition ${entry.repetition}, seed ${entry.seed}`}
            >
              <button
                type="button"
                aria-pressed={entry.repetition === repetition}
                aria-label={`Repetition ${entry.repetition}, seed ${entry.seed}`}
                onClick={() => setPicked(entry.repetition)}
              >
                {entry.repetition}
              </button>
            </Tip>
          ))}
        </div>
        {!reduced && (
          <div className="race-controls">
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
            <Tip text="Replay">
              <button
                type="button"
                className="race-button"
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
    </section>
  );
}
