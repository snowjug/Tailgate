import {
  Landmark,
  PenLine,
  Rocket,
  ShoppingCart,
  Ticket,
  Truck,
} from "lucide-react";
import type { CSSProperties } from "react";
import type { Gate } from "./Portals";

// Six small, looping scenes, one per gate. They are illustrations of the kind of failure each
// world attacks (a demand spike, two holds on one seat, a lease that expires, a posting made
// twice, two claims on one dock) and of what the gate of your own case does (a case is written, and
// mapped onto the worlds): they show no data and no result. All motion is CSS and stops under
// prefers-reduced-motion.

const LANES = [38, 75, 112];

function Commerce() {
  return (
    <svg viewBox="0 0 240 150" className="vignette" aria-hidden="true">
      {LANES.map((y, index) => (
        <path
          key={y}
          className="v-lane"
          style={{ animationDelay: `${index * -0.5}s` }}
          d={`M8 ${y} C 52 ${y}, 62 75, 92 75`}
        />
      ))}
      <path className="v-wave" d="M148 75 H 232" />
      <g className="v-core">
        <polygon
          className="v-hex"
          points="120,36 154,55.5 154,94.5 120,114 86,94.5 86,55.5"
        />
        <polygon
          className="v-hex inner"
          points="120,50 142,62.5 142,87.5 120,100 98,87.5 98,62.5"
        />
        <ShoppingCart x={106} y={61} width={28} height={28} />
      </g>
    </svg>
  );
}

const SEATS = [0, 1, 2, 3, 4, 5, 6, 7];

function Seats() {
  return (
    <svg viewBox="0 0 240 150" className="vignette" aria-hidden="true">
      {SEATS.map((seat) => {
        const x = 44 + (seat % 4) * 44;
        const y = 38 + Math.floor(seat / 4) * 46;
        return (
          <rect
            key={seat}
            className="v-seat"
            data-clash={seat === 5}
            x={x}
            y={y}
            width={32}
            height={32}
            rx={9}
          />
        );
      })}
      <circle className="v-hold a" cx={0} cy={0} r={6} />
      <circle className="v-hold b" cx={0} cy={0} r={6} />
      <g className="v-ticket">
        <Ticket x={152} y={84} width={20} height={20} />
      </g>
    </svg>
  );
}

const STAGES = [34, 90, 146, 202];

function Pipeline() {
  return (
    <svg viewBox="0 0 240 150" className="vignette" aria-hidden="true">
      <path className="v-rail" d="M34 75 H 202" />
      <path className="v-flow" d="M34 75 H 202" />
      {STAGES.map((x, index) => (
        <circle
          key={x}
          className="v-stage"
          data-last={index === STAGES.length - 1}
          style={{ "--i": index } as CSSProperties}
          cx={x}
          cy={75}
          r={13}
        />
      ))}
      <circle className="v-stale" cx={202} cy={75} r={13} />
      <Rocket x={190} y={63} width={24} height={24} />
    </svg>
  );
}

const NOTES = [50, 72, 94];

function Notebook() {
  return (
    <svg viewBox="0 0 240 150" className="vignette" aria-hidden="true">
      <rect className="v-page" x="48" y="20" width="112" height="110" rx="12" />
      {NOTES.map((y, index) => (
        <path
          key={y}
          className="v-line"
          style={{ animationDelay: `${index * -0.6}s` }}
          d={`M68 ${y} H ${index === 2 ? 116 : 140}`}
        />
      ))}
      <path
        className="v-map"
        d="M160 52 C 180 52, 186 40, 206 40 M160 75 H 206 M160 98 C 180 98, 186 110, 206 110"
      />
      <circle className="v-mark" cx="212" cy="40" r="7" />
      <circle className="v-mark b" cx="212" cy="75" r="7" />
      <circle className="v-mark c" cx="212" cy="110" r="7" />
      <g className="v-pen">
        <PenLine x={112} y={90} width={26} height={26} />
      </g>
    </svg>
  );
}

const ENTRIES = [46, 66, 86];

function Ledger() {
  return (
    <svg viewBox="0 0 240 150" className="vignette" aria-hidden="true">
      <path className="v-lane" d="M72 60 H 156" />
      <path
        className="v-lane"
        style={{ animationDelay: "-0.6s" }}
        d="M72 92 H 156"
      />
      <g className="v-bank">
        <Landmark x={26} y={58} width={34} height={34} />
      </g>
      <rect className="v-page" x="164" y="22" width="64" height="106" rx="12" />
      {ENTRIES.map((y, index) => (
        <path
          key={y}
          className="v-line"
          style={{ animationDelay: `${index * -0.6}s` }}
          d={`M178 ${y} H ${index === 2 ? 202 : 214}`}
        />
      ))}
      <path className="v-twice" d="M178 106 H 202" />
    </svg>
  );
}

const PARCELS = [0, 1, 2];

function Dock() {
  return (
    <svg viewBox="0 0 240 150" className="vignette" aria-hidden="true">
      <path className="v-rail" d="M20 104 H 140" />
      {PARCELS.map((parcel) => (
        <rect
          key={parcel}
          className="v-box"
          style={{ "--i": parcel } as CSSProperties}
          x={20}
          y={88}
          width={18}
          height={18}
          rx={4}
        />
      ))}
      <rect className="v-dock" x="160" y="26" width="64" height="42" rx="10" />
      <rect
        className="v-dock"
        data-clash="true"
        x="160"
        y="82"
        width="64"
        height="42"
        rx="10"
      />
      <g className="v-truck">
        <Truck x={182} y={36} width={22} height={22} />
      </g>
    </svg>
  );
}

export function Vignette({ domain }: { domain: Gate }) {
  if (domain === "custom") return <Notebook />;
  if (domain === "ticketing") return <Seats />;
  if (domain === "devops") return <Pipeline />;
  if (domain === "banking") return <Ledger />;
  if (domain === "logistics") return <Dock />;
  return <Commerce />;
}
