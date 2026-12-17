import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export type AgentTone = "cyan" | "rose" | "emerald" | "violet";

// One line of the battle log: who acted (an icon, named for assistive technology) and what they did.
export function AgentRow({
  tone,
  icon: Icon,
  name,
  children,
}: {
  tone: AgentTone;
  icon: LucideIcon;
  name: string;
  children: ReactNode;
}) {
  return (
    <div className="agent-row" data-tone={tone}>
      <span className="agent-badge" title={name}>
        <Icon size={18} aria-hidden="true" />
      </span>
      <div className="agent-body">
        <span className="sr-only">{name}: </span>
        {children}
      </div>
    </div>
  );
}
