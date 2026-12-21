import { Trash2, X } from "lucide-react";
import { useRef, useState } from "react";
import { ApiError, request } from "../../api";
import { FORGET, forgetWords } from "../../copy/privacy";
import { useView } from "../../copy/view";
import { describeError } from "../../lib/errors";
import { useModal } from "../../session/useModal";

// What the server says it deleted: a word for the notebook, and the number of runs and of cases.
export interface Forgotten {
  notebook: "deleted" | "none" | "failed";
  runs: number;
  analyses: number;
}

type Stage =
  | { name: "ask" }
  | { name: "working" }
  | { name: "done"; result: Forgotten }
  | { name: "problem"; message: string };

// "Forget my data": one button, and before it does anything a sentence that says exactly what will be
// deleted and what will not. The server deletes only what belongs to this visitor's own cookie: the
// visitor's notebook, runs and cases. It never touches the shared notebook or any evidence.
export function ForgetData({
  open,
  onClose,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  // Called after the server deleted something, so the page can ask again what it holds for them.
  onDone?: () => void;
}) {
  const view = useView();
  const words = forgetWords(view);
  const sheet = useRef<HTMLDialogElement>(null);
  const [stage, setStage] = useState<Stage>({ name: "ask" });
  useModal(sheet, open);

  const close = () => {
    setStage({ name: "ask" });
    onClose();
  };

  async function forget() {
    setStage({ name: "working" });
    try {
      const result = await request<Forgotten>("/visitor/data", {
        method: "DELETE",
      });
      setStage({ name: "done", result });
      onDone?.();
    } catch (error) {
      const code = error instanceof ApiError ? error.code : "";
      const friendly = describeError(error, "forget");
      setStage({
        name: "problem",
        message:
          code === "run_in_progress"
            ? FORGET.inProgress
            : code === "not_a_visitor"
              ? FORGET.notAVisitor
              : [friendly.message, friendly.hint].filter(Boolean).join(" "),
      });
    }
  }

  return (
    <dialog
      ref={sheet}
      className="sheet forget-sheet"
      aria-label={FORGET.title}
      onClose={close}
      onClick={(event) => {
        if (event.target === sheet.current) close();
      }}
    >
      <div className="sheet-head">
        <h2>{FORGET.title}</h2>
        <button
          className="icon-button"
          onClick={close}
          aria-label={FORGET.close}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      {(stage.name === "ask" || stage.name === "working") && (
        <>
          <p>{FORGET.intro}</p>
          <ul className="forget-list">
            {words.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <p>{words.keeps}</p>
          <p>
            <strong>{FORGET.cannotUndo}</strong>
          </p>
          <div className="sheet-row">
            <button
              type="button"
              className="danger"
              disabled={stage.name === "working"}
              onClick={forget}
            >
              <Trash2 size={16} aria-hidden="true" />
              {stage.name === "working" ? FORGET.working : FORGET.confirm}
            </button>
            <button type="button" className="secondary" onClick={close}>
              {FORGET.cancel}
            </button>
          </div>
        </>
      )}
      {stage.name === "done" && (
        <div role="status">
          <p>
            <strong>
              {stage.result.notebook === "none" &&
              stage.result.runs === 0 &&
              stage.result.analyses === 0
                ? FORGET.nothing
                : stage.result.notebook === "failed"
                  ? words.notebook.failed
                  : FORGET.done}
            </strong>
          </p>
          <ul className="forget-list">
            <li>{words.notebook[stage.result.notebook]}</li>
            <li>{FORGET.runs(stage.result.runs)}</li>
            <li>{FORGET.analyses(stage.result.analyses)}</li>
          </ul>
          <div className="sheet-row">
            {stage.result.notebook === "failed" && (
              <button type="button" className="secondary" onClick={forget}>
                {FORGET.retry}
              </button>
            )}
            <button type="button" className="secondary" onClick={close}>
              {FORGET.close}
            </button>
          </div>
        </div>
      )}
      {stage.name === "problem" && (
        <div role="alert">
          <p>{stage.message}</p>
          <div className="sheet-row">
            <button type="button" className="secondary" onClick={forget}>
              {FORGET.retry}
            </button>
            <button type="button" className="secondary" onClick={close}>
              {FORGET.close}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
