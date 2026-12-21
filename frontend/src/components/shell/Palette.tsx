import { Search, type LucideIcon } from "lucide-react";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { shellWords } from "../../copy/ui";
import { useView } from "../../copy/view";

export interface Command {
  id: string;
  label: string;
  // A shortcut, shown at the right of the row.
  hint?: string;
  icon: LucideIcon;
  // Why the command cannot run now; it stays listed so nobody wonders where it went.
  disabled?: string;
  run: () => void;
}

// Ctrl or Cmd + K: jump anywhere, start a story, start a real run, present. A native modal
// dialog gives the focus trap, Escape and the return of focus for free.
export function Palette({
  open,
  onClose,
  commands,
}: {
  open: boolean;
  onClose: () => void;
  commands: Command[];
}) {
  const words = shellWords(useView()).palette;
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle
      ? commands.filter((command) =>
          command.label.toLowerCase().includes(needle),
        )
      : commands;
  }, [commands, query]);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) {
      setQuery("");
      setActive(0);
      if (typeof element.showModal === "function") element.showModal();
      else element.setAttribute("open", "");
      field.current?.focus();
    } else if (!open && element.open) {
      if (typeof element.close === "function") element.close();
      else element.removeAttribute("open");
    }
  }, [open]);

  function choose(command: Command | undefined) {
    if (!command || command.disabled) return;
    onClose();
    command.run();
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!shown.length) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((value) => (value + step + shown.length) % shown.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      choose(shown[active]);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="palette"
      aria-label={words.label}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialog.current) onClose();
      }}
    >
      <div className="palette-search">
        <Search size={18} aria-hidden="true" />
        <input
          ref={field}
          role="combobox"
          aria-label={words.search}
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={
            shown[active] ? `${listId}-${shown[active].id}` : undefined
          }
          autoComplete="off"
          spellCheck={false}
          placeholder={words.placeholder}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
        />
      </div>
      <ul
        id={listId}
        role="listbox"
        aria-label={words.list}
        className="palette-list"
      >
        {shown.map((command, index) => {
          const Icon = command.icon;
          return (
            <li
              key={command.id}
              id={`${listId}-${command.id}`}
              role="option"
              aria-selected={index === active}
              aria-disabled={command.disabled ? true : undefined}
              data-active={index === active}
              onMouseMove={() => setActive(index)}
              onClick={() => choose(command)}
            >
              <Icon size={18} aria-hidden="true" />
              <span className="palette-label">
                {command.label}
                {command.disabled && (
                  <small className="palette-reason">{command.disabled}</small>
                )}
              </span>
              {command.hint && <kbd>{command.hint}</kbd>}
            </li>
          );
        })}
        {shown.length === 0 && (
          <li className="palette-none" role="presentation">
            {words.none}
          </li>
        )}
      </ul>
    </dialog>
  );
}
