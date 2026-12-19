import { PenLine } from "lucide-react";
import { domainLabel } from "../../lib/labels";
import type { CaseContext } from "../../types";
import { CaseSource } from "./CaseSource";

// The Battle Room's header for a run of the visitor's own case: it says so, in which world it ran
// and how well that world fits, so no round below can be read as a run of one of the three samples.
export function CaseBanner({ context }: { context: CaseContext }) {
  const stated = context.assumptions ?? [];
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
