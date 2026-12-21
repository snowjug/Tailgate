import {
  ChevronsRight,
  ListOrdered,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { NARRATOR } from "../../copy/narrator";
import { useView } from "../../copy/view";
import { wordsFor } from "../../copy/words";
import { isReal } from "../../lib/providers";
import type { StoryLine } from "../../narrator/narrate";
import { useMediaQuery } from "../../session/useMediaQuery";
import type { RunSession } from "../../session/useRunSession";
import { useReadAloud } from "../../session/useReadAloud";
import { StoryList } from "./StoryList";
import { WhoIsWho } from "./WhoIsWho";
import { ROLE_ICON } from "./roleIcons";

// A line longer than this is set smaller, so that its panel keeps the controls under it in view.
const LONG_LINE = 200;

// The story of the run, told in words as it happens: one large caption (what has just happened and
// why it matters), what is going on right now, a "Why?" for two or three sentences more, and the
// story so far to scroll back through. Everything it says is derived from the run's events by
// narrator/narrate.ts; no model is asked and nothing an AI wrote is quoted.
// On a wide screen the Plain view gives it a column of its own beside the picture. The story so far
// stands open under the controls there when the window is tall enough for lines to be read whole;
// in a shorter window it opens on request, so that no line is shown as a half-sentence.
export function Narrator({
  run,
  variant,
}: {
  run: RunSession;
  variant: "float" | "inline";
}) {
  const viewMode = useView();
  const words = wordsFor(viewMode);
  const { narration, view, session, chapter, reading } = run;
  const caption = narration.caption;
  const wide = useMediaQuery("(min-width: 921px)");
  const roomy = useMediaQuery("(min-height: 860px)");
  const side = variant === "float" && wide && viewMode === "plain";
  const listBeside = side && roomy;
  const [storyOpen, setStoryOpen] = useState(false);
  const [legend, setLegend] = useState(false);
  const [captionWhy, setCaptionWhy] = useState(false);
  const [listWhy, setListWhy] = useState<ReadonlySet<string>>(new Set());
  const speech = useReadAloud(caption?.text ?? null, caption?.id ?? null);
  const heldByWhy = useRef(false);
  const list = useRef<HTMLDivElement | null>(null);

  const total = chapter?.record?.events.length ?? 0;
  const revealed = chapter?.revealed ?? 0;
  const everythingShown = total > 0 && revealed >= total;
  const running = view?.phase === "running" || view?.phase === "queued";
  const ends = [...reading.keys()].sort((a, b) => a - b);
  const listShown = storyOpen || listBeside;

  // Open "Why?" while the story plays and it holds still; closing it lets the story go on.
  useEffect(() => {
    if (captionWhy && !session.paused && !everythingShown) {
      heldByWhy.current = true;
      run.pause(true);
    } else if (!captionWhy && heldByWhy.current) {
      heldByWhy.current = false;
      run.pause(false);
    }
    // Only the toggle decides: the story's own state changing must not re-run this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [captionWhy]);

  // New lines scroll the open list to its end.
  useEffect(() => {
    if (listShown && list.current)
      list.current.scrollTop = list.current.scrollHeight;
  }, [listShown, narration.lines.length]);

  if (!view || !caption) return null;

  const step = (direction: 1 | -1) => {
    if (direction === 1) {
      const next = ends.find((sequence) => sequence >= revealed);
      if (next !== undefined) run.seek(next + 1);
    } else {
      const previous = [...ends]
        .reverse()
        .find((sequence) => sequence < caption.sequence);
      run.seek((previous ?? ends[0] ?? 0) + 1);
    }
  };
  const jump = (line: StoryLine) => run.seek(line.sequence + 1);
  const Icon = ROLE_ICON[caption.actor];
  const actor =
    caption.actor === "system" ? null : words.role(caption.actor).short;
  const waiting =
    running &&
    Boolean(chapter?.liveId) &&
    revealed >= total &&
    isReal(view.source) &&
    view.waiting === null;
  const toggleListWhy = (id: string) =>
    setListWhy((open) => {
      const next = new Set(open);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <section
      className="narrator"
      data-variant={variant}
      data-tone={caption.tone}
      data-actor={caption.actor}
      aria-label={NARRATOR.region}
      data-testid="narrator"
    >
      {listShown && !listBeside && (
        <div className="narrator-story" ref={list} tabIndex={-1}>
          <StoryList
            lines={narration.lines}
            currentId={caption.id}
            openWhy={listWhy}
            onWhy={toggleListWhy}
            onJump={chapter?.record ? jump : null}
          />
        </div>
      )}
      {legend && <WhoIsWho onClose={() => setLegend(false)} />}

      <div className="narrator-top">
        {narration.round !== null && narration.rounds !== null && (
          <span className="narrator-round">
            {NARRATOR.round(narration.round, narration.rounds)}
          </span>
        )}
        {actor && (
          <span className="narrator-actor" data-actor={caption.actor}>
            <Icon size={16} aria-hidden="true" />
            {actor}
          </span>
        )}
      </div>

      <p
        className="narrator-text"
        data-long={caption.text.length > LONG_LINE ? "true" : undefined}
        // The builders' view keeps the one status line it always had (the Arena's headline); the
        // narrator is a live region where it is the story, in the Plain view.
        role={viewMode === "plain" ? "status" : undefined}
        aria-live={viewMode === "plain" ? "polite" : undefined}
        aria-atomic={viewMode === "plain" ? "true" : undefined}
      >
        {caption.text}
      </p>

      {caption.now && !everythingShown && (
        <p className="narrator-now">
          <strong>{NARRATOR.now}:</strong> {caption.now}
        </p>
      )}
      {waiting && (
        <p className="narrator-wait">
          {run.modelWait ? NARRATOR.waitingLong : NARRATOR.waitingAI}
        </p>
      )}
      {captionWhy && <p className="narrator-why">{caption.why}</p>}

      <div className="narrator-tools" role="group" aria-label={NARRATOR.region}>
        <button
          type="button"
          className="link-button"
          data-why
          aria-expanded={captionWhy}
          onClick={() => setCaptionWhy((open) => !open)}
        >
          {captionWhy ? NARRATOR.hideWhy : NARRATOR.why}
        </button>
        {viewMode === "plain" && chapter?.record && (
          <>
            <button
              type="button"
              className="secondary compact"
              onClick={() => step(-1)}
              disabled={revealed <= (ends[0] ?? 0) + 1}
              aria-label={NARRATOR.back}
              title={NARRATOR.back}
            >
              <SkipBack size={15} aria-hidden="true" />
              <span className="btn-text">{NARRATOR.backShort}</span>
            </button>
            {!everythingShown && (
              <button
                type="button"
                className="secondary compact"
                onClick={() => run.pause(!session.paused)}
                data-primary
                aria-pressed={!session.paused}
              >
                {session.paused ? (
                  <Play size={15} aria-hidden="true" />
                ) : (
                  <Pause size={15} aria-hidden="true" />
                )}
                <span className="btn-text">
                  {session.paused ? NARRATOR.play : NARRATOR.pause}
                </span>
              </button>
            )}
            <button
              type="button"
              className="secondary compact"
              onClick={() => step(1)}
              data-primary
              disabled={everythingShown}
              aria-label={NARRATOR.next}
              title={NARRATOR.next}
            >
              <SkipForward size={15} aria-hidden="true" />
              <span className="btn-text">{NARRATOR.nextShort}</span>
            </button>
            {!everythingShown && (
              <button
                type="button"
                className="secondary compact"
                onClick={run.skip}
                data-primary
                title={NARRATOR.skip}
              >
                <ChevronsRight size={15} aria-hidden="true" />
                <span className="btn-text">{NARRATOR.skip}</span>
              </button>
            )}
          </>
        )}
        {!listBeside && (
          <button
            type="button"
            className="secondary compact"
            data-text
            aria-expanded={storyOpen}
            onClick={() => setStoryOpen((open) => !open)}
          >
            <ListOrdered size={15} aria-hidden="true" />
            <span className="btn-text">
              {NARRATOR.story} ({narration.lines.length})
            </span>
          </button>
        )}
        <button
          type="button"
          className="secondary compact"
          data-text
          aria-expanded={legend}
          onClick={() => setLegend((open) => !open)}
        >
          <Users size={15} aria-hidden="true" />
          <span className="btn-text">{NARRATOR.whoIs}</span>
        </button>
        {speech.supported && (
          <button
            type="button"
            className="secondary compact"
            data-text
            aria-pressed={speech.on}
            onClick={speech.toggle}
          >
            {speech.on ? (
              <VolumeX size={15} aria-hidden="true" />
            ) : (
              <Volume2 size={15} aria-hidden="true" />
            )}
            <span className="btn-text">
              {speech.on ? NARRATOR.stopReading : NARRATOR.readAloud}
            </span>
          </button>
        )}
      </div>
      {listBeside && (
        <div className="narrator-story" data-side ref={list} tabIndex={-1}>
          <h3 className="narrator-story-title">{NARRATOR.story}</h3>
          <StoryList
            lines={narration.lines}
            currentId={caption.id}
            openWhy={listWhy}
            onWhy={toggleListWhy}
            onJump={chapter?.record ? jump : null}
          />
        </div>
      )}
    </section>
  );
}
