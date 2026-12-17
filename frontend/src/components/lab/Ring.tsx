// A progress ring: the track, and the share of it that is done.
export function Ring({ share, size = 26 }: { share: number; size?: number }) {
  const radius = (size - 4) / 2;
  const length = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(1, share));
  const middle = size / 2;
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      width={size}
      height={size}
      className="lab-ring"
      aria-hidden="true"
    >
      <circle className="lab-ring-track" cx={middle} cy={middle} r={radius} />
      <circle
        className="lab-ring-value"
        cx={middle}
        cy={middle}
        r={radius}
        strokeDasharray={`${length * clamped} ${length}`}
        transform={`rotate(-90 ${middle} ${middle})`}
      />
    </svg>
  );
}
