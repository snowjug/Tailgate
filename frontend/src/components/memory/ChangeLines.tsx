import { Layers, ShieldAlert, Swords, type LucideIcon } from "lucide-react";
import {
  roundChange,
  type ChangeKind,
  type ChangeLine,
  type Part,
} from "../../lib/changes";
import type { RoundView } from "../../lib/runView";

const ICON: Record<ChangeKind, LucideIcon> = {
  attacked: Swords,
  proved: ShieldAlert,
  plan: Layers,
};
const KIND_WORD: Record<ChangeKind, string> = {
  attacked: "Attack",
  proved: "Verdict",
  plan: "Plan",
};

function Words({ parts }: { parts: Part[] }) {
  return parts.map((part, index) =>
    typeof part === "string" ? (
      part
    ) : (
      <code key={index} className="mono">
        {part.id}
      </code>
    ),
  );
}

// The sentences of what changed: one icon and one plain sentence each. The ids inside them are
// set as code; the kind is also said to a screen reader, because the icon is only a picture.
export function ChangeLines({ lines }: { lines: ChangeLine[] }) {
  return (
    <ul className="change-lines">
      {lines.map((line, index) => {
        const Icon = ICON[line.kind];
        return (
          <li key={index} data-kind={line.kind}>
            <Icon size={14} aria-hidden="true" />
            <span>
              <span className="sr-only">{KIND_WORD[line.kind]}: </span>
              <Words parts={line.parts} />
            </span>
          </li>
        );
      })}
    </ul>
  );
}

// One round's sentences, as a tile shows them.
export function RoundChanges({
  round,
  settled,
}: {
  round: RoundView;
  settled: boolean;
}) {
  const { lines } = roundChange(round, settled);
  if (!lines.length) return null;
  return <ChangeLines lines={lines} />;
}
