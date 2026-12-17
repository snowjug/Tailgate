import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";

interface Props {
  value: string;
  label: string;
}

// Copies a value (an id, a test name) and confirms with an icon and a spoken status.
export function CopyButton({ value, label }: Props) {
  const [done, setDone] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const copy = () => {
    const finish = (result: "copied" | "failed") => {
      setDone(result);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setDone("idle"), 1800);
    };
    const clipboard =
      typeof navigator === "undefined" ? undefined : navigator.clipboard;
    if (!clipboard) return finish("failed");
    clipboard.writeText(value).then(
      () => finish("copied"),
      () => finish("failed"),
    );
  };
  return (
    <>
      <button
        type="button"
        className={`v-icon-button${done === "copied" ? " is-done" : ""}`}
        aria-label={label}
        title={label}
        onClick={copy}
      >
        {done === "copied" ? (
          <Check size={16} aria-hidden="true" />
        ) : (
          <Copy size={16} aria-hidden="true" />
        )}
      </button>
      <span className="sr-only" role="status">
        {done === "copied" ? "Copied" : done === "failed" ? "Copy failed" : ""}
      </span>
    </>
  );
}
