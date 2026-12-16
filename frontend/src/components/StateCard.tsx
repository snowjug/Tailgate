import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

interface Props {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  hint?: string;
  actions?: ReactNode;
  tone?: "info" | "error";
  center?: boolean;
}

// One designed shape for every empty, loading-failed and error state.
export function StateCard({
  icon: Icon,
  title,
  children,
  hint,
  actions,
  tone = "info",
  center = false,
}: Props) {
  return (
    <div
      className={`state ${tone === "error" ? "error" : ""} ${center ? "center" : ""}`}
      role={tone === "error" ? "alert" : "status"}
    >
      <span className="state-icon" aria-hidden="true">
        <Icon size={22} />
      </span>
      <div className="state-body">
        <h3>{title}</h3>
        {children && <p>{children}</p>}
        {hint && <p className="state-hint">{hint}</p>}
        {actions && <div className="state-actions">{actions}</div>}
      </div>
    </div>
  );
}
