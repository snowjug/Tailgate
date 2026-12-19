import { LEVELS, type Level } from "../../lib/cases";

// PROVED, MAPPED or HYPOTHETICAL: the three words of the evidence levels, with what each means as
// its tooltip. Colour never carries the level alone: the word is always there.
export function LevelTag({ level }: { level: Level }) {
  return (
    <span className="level" data-level={level} title={LEVELS[level].meaning}>
      {LEVELS[level].word}
    </span>
  );
}
