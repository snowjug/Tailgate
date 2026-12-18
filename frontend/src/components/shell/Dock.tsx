import type { CSSProperties } from "react";
import { PLACES, indexOfPlace } from "../../lib/places";
import type { Screen } from "../../types";

// The five places as stations on one track. The puck that marks the current station slides to the
// next one on a spring; on a phone the dock is a tab bar along the bottom edge.
export function Dock({
  place,
  onGo,
}: {
  place: Screen;
  onGo: (place: Screen) => void;
}) {
  const style = { "--index": indexOfPlace(place) } as CSSProperties;
  return (
    <nav className="dock" aria-label="Main navigation" style={style}>
      <span className="dock-puck" aria-hidden="true" />
      {PLACES.map(({ id, name, short, icon: Icon }) => (
        <button
          key={id}
          className="dock-stop"
          aria-current={place === id ? "page" : undefined}
          aria-label={name}
          onClick={() => onGo(id)}
        >
          <Icon size={20} aria-hidden="true" />
          <span aria-hidden="true">{short}</span>
        </button>
      ))}
    </nav>
  );
}
