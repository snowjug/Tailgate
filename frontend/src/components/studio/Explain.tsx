import {
  BookOpen,
  Compass,
  ShieldCheck,
  Swords,
  type LucideIcon,
} from "lucide-react";
import { useId, useState } from "react";
import { HOW, TRUST } from "../../copy/home";
import { useMediaQuery } from "../../session/useMediaQuery";

const STEP_ICON: LucideIcon[] = [Compass, Swords, ShieldCheck, BookOpen];

// The four steps of a run, in a line under the situations. On a phone it is folded, and opens on
// request, so the choice and the Start button stay on the first screen.
export function HowItWorks() {
  const id = useId();
  const narrow = useMediaQuery("(max-width: 640px)");
  const [opened, setOpened] = useState(false);
  const shown = !narrow || opened;
  return (
    <section className="how" aria-labelledby={`${id}-title`} data-tour="how">
      <div className="how-head">
        <h2 id={`${id}-title`}>{HOW.title}</h2>
        {narrow && (
          <button
            type="button"
            className="link-button"
            aria-expanded={opened}
            aria-controls={`${id}-steps`}
            onClick={() => setOpened((open) => !open)}
          >
            {opened ? HOW.hide : HOW.show}
          </button>
        )}
      </div>
      {shown && (
        <ol className="how-steps" id={`${id}-steps`}>
          {HOW.steps.map((step, index) => {
            const Icon = STEP_ICON[index];
            return (
              <li key={step.name}>
                <span className="how-icon" aria-hidden="true">
                  <Icon size={18} />
                </span>
                <span>
                  <strong>
                    {index + 1}. {step.name}
                  </strong>
                  <span className="how-text">{step.text}</span>
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

// Three reasons to believe what the app says, and the honesty line about the practice world.
export function TrustStrip() {
  const id = useId();
  return (
    <section className="trust" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{TRUST.title}</h2>
      <ul>
        {TRUST.points.map((point) => (
          <li key={point.title}>
            <ShieldCheck size={16} aria-hidden="true" />
            <span>
              <strong>{point.title}.</strong> {point.text}
            </span>
          </li>
        ))}
      </ul>
      <p className="trust-practice">{TRUST.practice}</p>
    </section>
  );
}
