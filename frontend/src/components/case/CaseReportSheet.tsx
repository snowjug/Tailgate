import { Check, Copy, Download, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { REPORT, SHEET } from "../../copy/cases";
import { useView } from "../../copy/view";
import { LEVELS } from "../../lib/cases";
import { buildCaseReport, caseReportMarkdown } from "../../lib/caseReport";
import { useModal } from "../../session/useModal";
import type { RunSession } from "../../session/useRunSession";
import { LevelTag } from "./LevelTag";
import { CaseReportBody } from "./CaseReportBody";

// The Case report, opened from the Arena beside "What changed": your case, what was tested and
// why, then what was PROVED, MAPPED and HYPOTHETICAL (in Plain: what we tested, what we compared
// with a similar situation, and what an AI only guessed), what was not tested, and what to do next.
// It is built in the browser from the run's own data, and the Markdown export is built from the
// same data, so the two say the same.
export function CaseReportSheet({
  run,
  open,
  onClose,
}: {
  run: RunSession;
  open: boolean;
  onClose: () => void;
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  useModal(sheet, open);
  const mode = useView();
  const words = SHEET[mode];
  const { view } = run;
  const context = view?.case ?? null;
  const report = useMemo(
    () => (view && context ? buildCaseReport(view, context) : null),
    [view, context],
  );
  const markdown = useMemo(
    () => (report ? caseReportMarkdown(report, mode) : ""),
    [report, mode],
  );
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function copy() {
    const done = (result: "copied" | "failed") => {
      setCopied(result);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied("idle"), 1800);
    };
    const clipboard =
      typeof navigator === "undefined" ? undefined : navigator.clipboard;
    if (!clipboard) return done("failed");
    clipboard.writeText(markdown).then(
      () => done("copied"),
      () => done("failed"),
    );
  }

  function download() {
    const url = URL.createObjectURL(
      new Blob([markdown], { type: "text/markdown;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `tailgate-case-report-${view?.id.slice(0, 8) ?? "run"}.md`;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <dialog
      ref={sheet}
      className="sheet changes-sheet case-sheet"
      aria-label="Case report"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === sheet.current) onClose();
      }}
    >
      <div className="sheet-head">
        <h2>{REPORT.title}</h2>
        <button className="icon-button" onClick={onClose} aria-label="Close">
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      {open && report && (
        <>
          <div className="case-export">
            <button
              type="button"
              className="secondary compact"
              onClick={download}
            >
              <Download size={16} aria-hidden="true" />
              {words.download}
            </button>
            <button type="button" className="secondary compact" onClick={copy}>
              {copied === "copied" ? (
                <Check size={16} aria-hidden="true" />
              ) : (
                <Copy size={16} aria-hidden="true" />
              )}
              {words.copy}
            </button>
            <span className="sr-only" role="status">
              {copied === "copied"
                ? words.copied
                : copied === "failed"
                  ? words.copyFailed
                  : ""}
            </span>
          </div>
          <CaseReportBody report={report} />
          {mode === "technical" && (
            <p className="case-note">
              <LevelTag level="proved" /> {LEVELS.proved.meaning}{" "}
              <LevelTag level="mapped" /> {LEVELS.mapped.meaning}{" "}
              <LevelTag level="hypothetical" /> {LEVELS.hypothetical.meaning}
            </p>
          )}
        </>
      )}
    </dialog>
  );
}
