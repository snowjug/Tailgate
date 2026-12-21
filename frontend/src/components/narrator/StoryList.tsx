import { Fragment } from "react";
import { NARRATOR } from "../../copy/narrator";
import type { StoryLine } from "../../narrator/narrate";
import { ROLE_ICON } from "./roleIcons";

// "The story so far": every line told until now, newest last. Each line can be opened for its
// reason, and pressed to go back to that step.
export function StoryList({
  lines,
  currentId,
  openWhy,
  onWhy,
  onJump,
}: {
  lines: StoryLine[];
  currentId: string | null;
  openWhy: ReadonlySet<string>;
  onWhy: (id: string) => void;
  onJump: ((line: StoryLine) => void) | null;
}) {
  if (lines.length === 0)
    return <p className="story-empty">{NARRATOR.storyEmpty}</p>;
  return (
    <ol className="story-list" aria-label={NARRATOR.story}>
      {lines.map((line) => {
        const Icon = ROLE_ICON[line.actor];
        const open = openWhy.has(line.id);
        return (
          <Fragment key={line.id}>
            <li
              data-tone={line.tone}
              data-actor={line.actor}
              aria-current={line.id === currentId ? "step" : undefined}
            >
              <span className="story-icon" aria-hidden="true">
                <Icon size={16} />
              </span>
              <div className="story-body">
                {line.round !== null && (
                  <span className="story-round">Round {line.round}</span>
                )}
                <p>{line.text}</p>
                <div className="story-tools">
                  <button
                    type="button"
                    className="link-button"
                    data-why
                    aria-expanded={open}
                    onClick={() => onWhy(line.id)}
                  >
                    {open ? NARRATOR.hideWhy : NARRATOR.why}
                  </button>
                  {onJump && (
                    <button
                      type="button"
                      className="link-button"
                      onClick={() => onJump(line)}
                    >
                      {NARRATOR.jump}
                    </button>
                  )}
                </div>
                {open && <p className="story-why">{line.why}</p>}
              </div>
            </li>
          </Fragment>
        );
      })}
    </ol>
  );
}
