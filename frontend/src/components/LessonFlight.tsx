import { animate, stagger } from "animejs";
import { BookOpen } from "lucide-react";
import { useEffect, useRef } from "react";
import { usePrefersReducedMotion } from "../session/usePrefersReducedMotion";

interface Props {
  count: number;
  from: string;
  to: string;
}

// The only travelling motion in the app, and it carries meaning: it shows the verified
// lessons leaving one domain's run for the next one.
export function LessonFlight({ count, from, to }: Props) {
  const rail = useRef<HTMLDivElement>(null);
  const group = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();
  useEffect(() => {
    if (!rail.current || !group.current || reduced) return;
    const distance = Math.max(
      rail.current.clientWidth - group.current.clientWidth,
      0,
    );
    const travel = animate(group.current, {
      translateX: [0, distance],
      duration: 1100,
      ease: "inOutQuad",
    });
    const reveal = animate(group.current.children, {
      opacity: [0, 1],
      delay: stagger(120),
      duration: 300,
    });
    return () => {
      travel.revert();
      reveal.revert();
    };
  }, [reduced]);
  return (
    <div className="flight" role="status">
      <p>
        <b>
          {count} verified {count === 1 ? "lesson travels" : "lessons travel"}
        </b>{" "}
        from {from} to {to}
      </p>
      <div className="flight-lane" aria-hidden="true">
        <span className="flight-end">{from}</span>
        <div className="flight-rail" ref={rail}>
          <div className="flight-group" ref={group}>
            {Array.from({ length: count }, (_, index) => (
              <span className="flight-token" key={index}>
                <BookOpen size={13} />
                Lesson {index + 1}
              </span>
            ))}
          </div>
        </div>
        <span className="flight-end">{to}</span>
      </div>
    </div>
  );
}
