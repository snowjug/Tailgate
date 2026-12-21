import { X, type LucideIcon } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";

interface Props {
  // A new key moves focus into the drawer again, so a screen reader hears the new title.
  selection: string;
  title: string;
  icon: LucideIcon;
  tone: "violet" | "cyan" | "emerald" | "rose" | "neutral";
  // The whole sheet is technical details, opened from a "Technical details" section.
  technical?: boolean;
  onClose: () => void;
  children: ReactNode;
}

// Right-hand panel on wide screens, bottom sheet on phones. Escape is handled by the Vault.
export function Drawer({
  selection,
  title,
  icon: Icon,
  tone,
  technical = false,
  onClose,
  children,
}: Props) {
  const heading = useId();
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    panel.current?.focus({ preventScroll: true });
  }, [selection]);
  return (
    <aside
      className="v-drawer"
      role="dialog"
      aria-modal="false"
      aria-labelledby={heading}
      tabIndex={-1}
      ref={panel}
      data-testid="vault-drawer"
      data-technical={technical ? "true" : undefined}
    >
      <header className="v-drawer-head">
        <span className={`v-drawer-icon v-tone-${tone}`} aria-hidden="true">
          <Icon size={20} />
        </span>
        <h3 id={heading}>{title}</h3>
        <button
          type="button"
          className="v-icon-button"
          aria-label="Close details"
          title="Close (Escape)"
          onClick={onClose}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </header>
      <div className="v-drawer-body">{children}</div>
    </aside>
  );
}
