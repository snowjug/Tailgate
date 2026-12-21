import { PenLine } from "lucide-react";
import { BANNER } from "../../copy/cases";
import { useView } from "../../copy/view";
import { assumptionPhrase, fitOf } from "../../lib/cases";
import { domainLabel } from "../../lib/labels";
import { wordsFor } from "../../copy/words";
import type { CaseContext } from "../../types";
import { CaseSource } from "./CaseSource";

// The Battle Room's header for a run of the visitor's own case: it says so, in which world it ran
// and how well that world fits, so no round below can be read as a run of one of the five worlds.
export function CaseBanner({ context }: { context: CaseContext }) {
  const view = useView();
  const stated = context.assumptions ?? [];
  if (view === "plain") {
    const phrases = stated.map((item) =>
      assumptionPhrase(item.knob, item.value, item.phrase, "plain"),
    );
    return (
      <div className="case-banner" data-testid="case-banner" data-words="plain">
        <PenLine size={16} aria-hidden="true" />
        <strong>{BANNER.title}</strong>
        <span>
          {BANNER.world(
            wordsFor("plain").world(context.plan.world).title,
            fitOf(context, "plain").word.toLowerCase(),
          )}
          {phrases.length > 0 && BANNER.numbers(phrases.join(", "))}
        </span>
        <CaseSource source={context.source} model={context.model} />
      </div>
    );
  }
  return (
    <div className="case-banner" data-testid="case-banner">
      <PenLine size={16} aria-hidden="true" />
      <strong>Your own case</strong>
      <span>
        Run in the closest world, {domainLabel(context.plan.world)}. Fit:{" "}
        {context.plan.fit}.
        {stated.length > 0 &&
          ` At ${stated.map((item) => item.phrase).join(", ")}.`}
      </span>
      <CaseSource source={context.source} model={context.model} />
    </div>
  );
}
