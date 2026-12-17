import { Rocket, ShoppingCart, Ticket } from "lucide-react";
import type { CSSProperties } from "react";
import type { Domain } from "../../types";

// Three small, looping scenes, one per world. They are illustrations of the kind of failure each
// world attacks (a demand spike, two holds on one seat, a lease that expires): they show no data
// and no result. All motion is CSS and stops under prefers-reduced-motion.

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

export function Vignette({ domain }: { domain: Domain }) {
  if (domain === "ticketing") return <Seats />;
  if (domain === "devops") return <Pipeline />;
  return <Commerce />;
}
