import {
  BookOpen,
  Check,
  Hexagon,
  Layers,
  ScanLine,
  ShieldCheck,
  TriangleAlert,
  X,
} from "lucide-react";
import { Count } from "../Count";
import {
  PICTURE,
  chipLabel,
  lessonFrom,
  planTag,
  recalledTitle,
  roundLabel,
} from "../../copy/picture";
import { useView, type ViewMode } from "../../copy/view";
import { wordsFor } from "../../copy/words";
import type { Scene, SceneTest, TestState } from "../../lib/scene";
import { GLYPH_ICON, worldIcons } from "./glyphs";
import { CHIPS_INSET, ringRadius, type Layout, type Point } from "./geometry";

const STATE_ICON: Record<TestState, typeof Check> = {
  running: ScanLine,
  failed: X,
  fixed: ShieldCheck,
  unresolved: TriangleAlert,
  passed: Check,
};

function place(layout: Layout, point: Point): React.CSSProperties {
  return {
    left: `${(point.x / layout.width) * 100}%`,
    top: `${(point.y / layout.height) * 100}%`,
  };
}

function Chip({
  test,
  fresh,
  view,
}: {
  test: SceneTest;
  fresh: boolean;
  view: ViewMode;
}) {
  const words = wordsFor(view);
  const State = STATE_ICON[test.state];
  const Glyph = test.glyph ? GLYPH_ICON[test.glyph.icon] : null;
  const name = words.test(test.id).title;
  const label = chipLabel(view, name, test.state, test.glyph?.value ?? null);
  return (
    <li
      className="test-chip"
      data-state={test.state}
      data-fresh={fresh}
      data-testid="scene-test"
      aria-label={label}
      title={label}
    >
      <State size={14} aria-hidden="true" />
      <span className={view === "plain" ? "chip-name" : "mono"}>{name}</span>
      {Glyph && test.state !== "passed" && (
        <span className="glyph" data-state={test.state}>
          <Glyph size={14} aria-hidden="true" />
          {test.glyph?.value && <b>{test.glyph.value}</b>}
        </span>
      )}
      {test.fromLesson && (
        <span
          className="from-lesson"
          title={lessonFrom(view, words.world(test.fromLesson).title)}
        >
          <BookOpen size={13} aria-hidden="true" />
        </span>
      )}
    </li>
  );
}

// Text lives here, in HTML over the scene, so it stays crisp and keeps its own type size.
// The budget: a word or two per label, ids and numerals, nothing a viewer must read.
export function Hud({
  scene,
  layout,
  freshTest,
}: {
  scene: Scene;
  layout: Layout;
  freshTest: string | null;
}) {
  const view = useView();
  const words = wordsFor(view);
  const picture = PICTURE[view];
  const offset = (point: Point, dy: number): Point => ({
    x: point.x,
    y: point.y + dy,
  });
  const [WorldA] = worldIcons(scene.domain);
  const version = scene.layers.length
    ? scene.layers[scene.layers.length - 1].plan
    : 1;
  const plan = planTag(view, version);

  // The verdict is the final regression's, as in the Battle Room: a test picked in two rounds is
  // one test. A run with no final regression is counted by its rows.
  const passing = scene.final.total
    ? scene.final.passing
    : scene.tests.filter((t) => t.state === "passed" || t.state === "fixed")
        .length;
  const total = scene.final.total || scene.tests.length;
  const broke = scene.tests.filter(
    (t) => t.state !== "passed" && t.state !== "running",
  ).length;
  return (
    <div className="hud">
      <span
        className="agent-label"
        data-tone="cyan"
        style={place(layout, offset(layout.strategist, layout.coreRadius + 36))}
      >
        {words.role("planner").short}
      </span>
      <span
        className="agent-label"
        data-tone="rose"
        style={place(layout, offset(layout.nemesis, layout.coreRadius + 36))}
      >
        {words.role("attacker").short}
      </span>
      <span
        className="agent-label"
        data-tone="violet"
        data-side={layout.name === "wide" ? "left" : undefined}
        style={
          layout.name === "wide"
            ? place(layout, {
                x: layout.hindsight.x - layout.coreRadius * 0.62 - 18,
                y: layout.hindsight.y,
              })
            : place(
                layout,
                offset(layout.hindsight, layout.coreRadius * 0.62 + 28),
              )
        }
      >
        {words.role("memory").short}
      </span>

      <div
        className="stored"
        data-tone="violet"
        style={place(layout, {
          x: layout.hindsight.x + layout.coreRadius * 0.62 + 96,
          y: layout.hindsight.y,
        })}
      >
        <BookOpen size={20} aria-hidden="true" />
        <Count value={scene.stored} className="numeral-sm" />
      </div>

      {scene.recalled && (
        <div
          className="recalled"
          data-tone="violet"
          style={place(layout, offset(layout.nemesis, -layout.coreRadius - 34))}
          title={recalledTitle(
            view,
            scene.recalled.count,
            scene.recalled.domains.map((domain) => words.world(domain).title),
          )}
        >
          <WorldA size={14} aria-hidden="true" />
          <BookOpen size={14} aria-hidden="true" />
          <b>×{scene.recalled.count}</b>
        </div>
      )}

      <div
        className="plan-pill"
        title={plan.title}
        style={place(layout, offset(layout.shield, layout.baseRadius * 0.5))}
      >
        <Layers size={14} aria-hidden="true" />
        <span className={view === "plain" ? undefined : "mono"}>
          {plan.text}
        </span>
      </div>

      <div
        className="round-pips"
        role="img"
        aria-label={roundLabel(view, scene.round, scene.rounds)}
        hidden={scene.phase === "completed"}
        style={
          layout.name === "wide"
            ? place(layout, {
                x: layout.shield.x,
                y:
                  layout.shield.y -
                  ringRadius(layout, scene.layers.length) -
                  26,
              })
            : undefined
        }
      >
        {Array.from({ length: scene.rounds }, (_, index) => (
          <Hexagon
            key={index}
            size={16}
            aria-hidden="true"
            data-on={index < scene.round}
            data-now={index + 1 === scene.round}
          />
        ))}
      </div>

      <ul
        className="test-chips"
        data-align={layout.name === "wide" ? "end" : "center"}
        style={
          layout.name === "wide"
            ? {
                top: `${(layout.chips.y / layout.height) * 100}%`,
                right: `${CHIPS_INSET}%`,
              }
            : place(layout, layout.chips)
        }
        aria-label={picture.chips}
      >
        {scene.current.map((test) => (
          <Chip
            key={`${test.round}:${test.id}`}
            test={test}
            fresh={freshTest === test.id}
            view={view}
          />
        ))}
      </ul>

      {scene.phase === "completed" && scene.tests.length > 0 && (
        <div className="result-strip" data-testid="scene-result">
          <span data-tone="emerald" title={picture.strip.held}>
            <Check size={18} aria-hidden="true" />
            <Count value={passing} className="numeral-sm" />
            <i>/{total}</i>
          </span>
          <span data-tone="rose" title={picture.strip.broke}>
            <X size={18} aria-hidden="true" />
            <Count value={broke} className="numeral-sm" />
          </span>
          <span data-tone="violet" title={picture.strip.saved}>
            <BookOpen size={18} aria-hidden="true" />
            <Count value={scene.stored} className="numeral-sm" />
          </span>
        </div>
      )}
    </div>
  );
}
