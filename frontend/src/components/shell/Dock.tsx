import type { CSSProperties } from "react";
import { placeWords } from "../../copy/ui";
import { useView } from "../../copy/view";
import { PLACES, indexOfPlace } from "../../lib/places";
import type { Screen } from "../../types";

// The five places as stations on one track. The puck that marks the current station slides to the
// next one on a spring; on a phone the dock is a tab bar along the bottom edge. In Plain each
// place is named for what it is for, with the product's own name beside it for those who know it.
export function Dock({
  place,
  onGo,
}: {
  place: Screen;
  onGo: (place: Screen) => void;
}) {
  const view = useView();
  const style = { "--index": indexOfPlace(place) } as CSSProperties;
  return (
    <nav
      className="dock"
      aria-label="Main navigation"
      style={style}
      data-tour="places"
    >
      <span className="dock-puck" aria-hidden="true" />
      {PLACES.map(({ id, icon: Icon }) => {
        const words = placeWords(view, id);
        return (
          <button
            key={id}
            className="dock-stop"
            aria-current={place === id ? "page" : undefined}
            aria-label={
              words.brand ? `${words.name} (${words.brand})` : words.name
            }
            onClick={() => onGo(id)}
          >
            <Icon size={20} aria-hidden="true" />
            <span aria-hidden="true">{words.short}</span>
          </button>
        );
      })}
    </nav>
  );
}
