import type { CSSProperties } from "react";
import { indexOfPlace } from "../../lib/places";
import type { Screen } from "../../types";

// The world behind the interface. It is one long scene with a landmark for each place, and the
// camera pans along it when you move: near, middle and far layers travel at different speeds.
// Only transforms animate, and everything here is ambience: it carries no data.
export function Backdrop({ place }: { place: Screen }) {
  const style = { "--place": indexOfPlace(place) } as CSSProperties;
  return (
    <div
      className="backdrop"
      data-place={place}
      style={style}
      aria-hidden="true"
    >
      <div className="backdrop-glow" />
      <div className="backdrop-sky" />
      <div className="backdrop-floor">
        <div className="backdrop-grid" />
      </div>
      <div className="backdrop-world">
        <svg className="landmark" data-place="studio" viewBox="0 0 1000 600">
          <path d="M60 400V386a22 22 0 0 1 44 0V400M896 400V386a22 22 0 0 1 44 0V400" />
          <path d="M40 400H960" strokeDasharray="2 14" />
        </svg>
        <svg className="landmark" data-place="arena" viewBox="0 0 1000 600">
          <path d="M110 520V212M76 212h68M890 520V212M856 212h68" />
          <circle cx="88" cy="194" r="9" />
          <circle cx="110" cy="194" r="9" />
          <circle cx="132" cy="194" r="9" />
          <circle cx="868" cy="194" r="9" />
          <circle cx="890" cy="194" r="9" />
          <circle cx="912" cy="194" r="9" />
          <path
            d="M88 206L10 520M132 206L220 520M868 206L780 520M912 206L990 520"
            strokeDasharray="2 12"
          />
          <path d="M40 520H960" strokeDasharray="2 14" />
        </svg>
        <svg className="landmark" data-place="battle" viewBox="0 0 1000 600">
          <path d="M60 230H940V400H60zM60 262H940M60 368H940" />
          <path d="M330 262V368M620 262V368" />
          <path
            d="M80 246h14M120 246h14M160 246h14M200 246h14M240 246h14M280 246h14M80 385h14M120 385h14M160 385h14M200 385h14M240 385h14M280 385h14"
            strokeLinecap="round"
          />
        </svg>
        <svg className="landmark" data-place="vault" viewBox="0 0 1000 600">
          <circle cx="500" cy="300" r="190" />
          <ellipse cx="500" cy="300" rx="190" ry="70" />
          <ellipse cx="500" cy="300" rx="70" ry="190" />
          <circle cx="390" cy="250" r="5" />
          <circle cx="610" cy="360" r="5" />
          <circle cx="470" cy="420" r="5" />
          <circle cx="560" cy="200" r="5" />
          <path d="M390 250L470 420L610 360L560 200z" strokeDasharray="2 10" />
        </svg>
        <svg className="landmark" data-place="lab" viewBox="0 0 1000 600">
          <path
            d="M120 520V320M170 520V250M270 520V380M320 520V300M420 520V260M470 520V350M570 520V330M620 520V230M720 520V400M770 520V340M870 520V300M40 520H960"
            strokeWidth="14"
            strokeLinecap="round"
          />
        </svg>
      </div>
    </div>
  );
}
