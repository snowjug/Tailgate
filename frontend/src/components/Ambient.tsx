import { useEffect, useRef } from "react";
import { usePrefersReducedMotion } from "../session/usePrefersReducedMotion";

interface Particle {
  x: number;
  y: number;
  speed: number;
  amplitude: number;
  frequency: number;
  phase: number;
  size: number;
  alpha: number;
  color: string;
}

const COLORS = ["34,211,238", "244,63,94", "139,92,246", "16,185,129"];
const HEX = 46;

// A tiny seeded generator keeps the field identical on every load.
function generator(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexGrid(width: number, height: number): HTMLCanvasElement {
  const grid = document.createElement("canvas");
  grid.width = width;
  grid.height = height;
  const context = grid.getContext("2d");
  if (!context) return grid;
  context.strokeStyle = "rgba(148, 163, 184, 0.055)";
  context.lineWidth = 1;
  const stepX = HEX * Math.sqrt(3);
  const stepY = HEX * 1.5;
  for (let row = -1; row * stepY < height + HEX; row++) {
    for (let column = -1; column * stepX < width + HEX; column++) {
      const x = column * stepX + (row % 2 ? stepX / 2 : 0);
      const y = row * stepY;
      context.beginPath();
      for (let corner = 0; corner < 6; corner++) {
        const angle = (Math.PI / 3) * corner + Math.PI / 6;
        const px = x + HEX * 0.5 * Math.cos(angle);
        const py = y + HEX * 0.5 * Math.sin(angle);
        if (corner === 0) context.moveTo(px, py);
        else context.lineTo(px, py);
      }
      context.closePath();
      context.stroke();
    }
  }
  return grid;
}

// A calm hex grid with a slow parallax and a handful of drifting particles. Pure ambience:
// it carries no data. Reduced motion, or a hidden tab, draws one still frame and stops.
export function Ambient() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;
    const random = generator(7);
    let width = 0;
    let height = 0;
    let grid: HTMLCanvasElement | null = null;
    let particles: Particle[] = [];
    let frame = 0;
    let pointerX = 0;
    let pointerY = 0;
    let driftX = 0;
    let driftY = 0;

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      element.width = Math.round(width * ratio);
      element.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      grid = hexGrid(width + 80, height + 80);
      particles = Array.from(
        { length: Math.round(Math.min(44, (width * height) / 36000)) },
        () => ({
          x: random() * width,
          y: random() * height,
          speed: 4 + random() * 10,
          amplitude: 6 + random() * 16,
          frequency: 0.25 + random() * 0.5,
          phase: random() * Math.PI * 2,
          size: 1.2 + random() * 2.2,
          alpha: 0.2 + random() * 0.35,
          color: COLORS[Math.floor(random() * COLORS.length)],
        }),
      );
    };

    const draw = (time: number) => {
      context.clearRect(0, 0, width, height);
      driftX += (pointerX - driftX) * 0.04;
      driftY += (pointerY - driftY) * 0.04;
      if (grid) context.drawImage(grid, -40 + driftX * 14, -40 + driftY * 14);
      for (const p of particles) {
        const x = (p.x + p.speed * time) % (width + 20);
        const y = p.y + Math.sin(time * p.frequency + p.phase) * p.amplitude;
        context.fillStyle = `rgba(${p.color},${p.alpha})`;
        context.beginPath();
        context.arc(x - 10 + driftX * 6, y + driftY * 6, p.size, 0, 7);
        context.fill();
      }
    };

    const loop = (now: number) => {
      draw(now / 1000);
      frame = window.requestAnimationFrame(loop);
    };
    const onPointer = (event: PointerEvent) => {
      pointerX = event.clientX / window.innerWidth - 0.5;
      pointerY = event.clientY / window.innerHeight - 0.5;
    };
    const onVisibility = () => {
      window.cancelAnimationFrame(frame);
      if (!document.hidden && !reduced)
        frame = window.requestAnimationFrame(loop);
    };

    resize();
    draw(0);
    window.addEventListener("resize", resize);
    if (!reduced) {
      window.addEventListener("pointermove", onPointer);
      document.addEventListener("visibilitychange", onVisibility);
      frame = window.requestAnimationFrame(loop);
    }
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [reduced]);

  return (
    <div className="ambient" aria-hidden="true">
      <canvas ref={canvas} />
    </div>
  );
}
