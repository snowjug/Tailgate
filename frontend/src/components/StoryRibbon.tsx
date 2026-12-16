import { Check, Minus } from "lucide-react";
import type { StoryStep } from "../lib/narrative";

const STATE_WORD = {
  done: "done",
  pending: "not reached yet",
  off: "not available while memory is off",
} as const;

interface Props {
  steps: StoryStep[];
  variant: "compact" | "full";
}

export function StoryRibbon({ steps, variant }: Props) {
  return (
    <ol className={`ribbon ${variant}`} aria-label="Story progress">
      {steps.map((step, index) => (
        <li
          key={step.id}
          className={`ribbon-step ${step.state}${step.current ? " current" : ""}`}
          aria-current={step.current ? "step" : undefined}
          title={`${step.label}: ${step.caption || step.blurb}`}
        >
          <span className="ribbon-mark" aria-hidden="true">
            {step.state === "done" ? (
              <Check size={14} strokeWidth={3} />
            ) : step.state === "off" ? (
              <Minus size={14} strokeWidth={3} />
            ) : (
              index + 1
            )}
          </span>
          <span className="ribbon-text">
            <span className="ribbon-label">
              {step.id === "reuse" && variant === "compact" ? (
                <>
                  <span className="long">Reuse in a new domain</span>
                  <span className="short">
                    Reuse
                    <span className="sr-only"> in a new domain</span>
                  </span>
                </>
              ) : (
                step.label
              )}
            </span>
            {variant === "full" && (
              <span className="ribbon-blurb">{step.caption || step.blurb}</span>
            )}
          </span>
          <span className="sr-only">
            {`, ${STATE_WORD[step.state]}${step.current ? ", current step" : ""}`}
          </span>
        </li>
      ))}
    </ol>
  );
}
