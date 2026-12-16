import { FileCheck2 } from "lucide-react";
import type { EvidenceFacts } from "../lib/evidence";

// Everything a reader needs to judge the numbers next to them: what, with which model, how.
export function EvidenceCaption({ facts }: { facts: EvidenceFacts }) {
  return (
    <figcaption className="evidence-caption">
      <p>
        <b>Measured, not estimated.</b> {facts.sentence} Cells are mean [min,
        max] across the repetitions.
      </p>
      <p className="caveat">{facts.sample}</p>
      {facts.gaps && <p>{facts.gaps}</p>}
      <ul className="protocol" aria-label="How it was measured">
        {facts.protocol.map((fact) => (
          <li key={fact}>{fact}</li>
        ))}
      </ul>
      <p className="evidence-source">
        <FileCheck2 size={14} aria-hidden="true" />
        <span>
          Measured {facts.measured} · {facts.requests}
          {facts.waited ? `, ${facts.waited}` : ""}
        </span>
      </p>
      <p className="evidence-source">
        <span aria-hidden="true" className="spacer" />
        <span>
          Raw records and checksums: <code>{facts.folder}</code>
        </span>
      </p>
    </figcaption>
  );
}
