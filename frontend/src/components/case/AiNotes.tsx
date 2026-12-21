import { Bot, Lightbulb, ListChecks } from "lucide-react";
import type { ReactNode } from "react";
import { NOTES, NOTE_TAGS } from "../../copy/cases";

// Words that this page did not write: an AI's, a fixed script's, or a fixed keyword list's. Each
// sits under a label that says who wrote it and that it was not tested, and everything an AI or a
// script wrote is marked data-ai-notes, so that it is never read as one of this page's own
// sentences. The keyword list is this product's own table, so its text is labelled but not marked.
export type Writer = "ai" | "script" | "keywords";

const ICON = { ai: Lightbulb, script: Bot, keywords: ListChecks } as const;

const marks = (writer: Writer) =>
  writer === "keywords" ? {} : { "data-ai-notes": "true" };

// A block of such text with one label over it. The label says who wrote it and that it was not
// tested, unless the block has a better one of its own.
export function AiNotes({
  writer,
  label,
  children,
}: {
  writer: Writer;
  label?: string;
  children: ReactNode;
}) {
  const Icon = ICON[writer];
  return (
    <div className="ai-notes" data-writer={writer} {...marks(writer)}>
      <p className="ai-notes-label">
        <Icon size={16} aria-hidden="true" />
        <span>{label ?? NOTES[writer]}</span>
      </p>
      {children}
    </div>
  );
}

// One line of such text that carries its own label, so that it still says who wrote it when it is
// read alone.
export function AiLine({
  writer,
  children,
}: {
  writer: Writer;
  children: ReactNode;
}) {
  const Icon = ICON[writer];
  return (
    <p className="ai-line" data-writer={writer} {...marks(writer)}>
      <Icon size={16} aria-hidden="true" />
      <strong>{NOTE_TAGS[writer]}.</strong> {children}
    </p>
  );
}
