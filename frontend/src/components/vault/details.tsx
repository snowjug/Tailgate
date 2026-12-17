import {
  BookOpen,
  FlaskConical,
  Info,
  KeyRound,
  Lock,
  PackageOpen,
  Sparkles,
  Timer,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import type { VaultData } from "../../lib/bank";
import { domainGlyph, opGlyph } from "../../lib/glyphs";
import type { OpRow, StepTarget } from "../../lib/memoryOps";
import type { RunView } from "../../lib/runView";
import {
  AboutBody,
  ConfigBody,
  DomainBody,
  HowToBody,
  LessonBody,
  ObservationBody,
  OpBody,
  ReadsBody,
  TestBody,
} from "./bodies";

type Tone = "violet" | "cyan" | "emerald" | "rose" | "neutral";

export interface DetailContext {
  data: VaultData | null;
  bank: string | null;
  rows: OpRow[];
  view: RunView | null;
  onSelect: (key: string) => void;
  onOpenStep?: (target: StepTarget) => void;
}

export interface Described {
  title: string;
  icon: LucideIcon;
  tone: Tone;
  body: ReactNode;
}

// Everything the drawer can show, chosen by the key of the node that was opened.
export function describeSelection(
  key: string,
  ctx: DetailContext,
): Described | null {
  const [kind, first = "", second = ""] = key.split(":");
  const data = ctx.data;
  if (kind === "lesson") {
    const lesson = data?.lessons.find((item) => item.id === first);
    return lesson
      ? {
          title: "Lesson",
          icon: BookOpen,
          tone: "violet",
          body: <LessonBody lesson={lesson} ctx={ctx} />,
        }
      : null;
  }
  if (kind === "obs") {
    const item = data?.observations.find((entry) => entry.id === first);
    return item
      ? {
          title: "Observation",
          icon: Sparkles,
          tone: "cyan",
          body: <ObservationBody item={item} ctx={ctx} />,
        }
      : null;
  }
  if (kind === "test")
    return {
      title: second,
      icon: FlaskConical,
      tone: "emerald",
      body: <TestBody failureClass={first} testId={second} ctx={ctx} />,
    };
  if (kind === "tile")
    return {
      title: domainGlyph(second).label,
      icon: domainGlyph(second).icon,
      tone: "neutral",
      body: <DomainBody failureClass={first} domain={second} ctx={ctx} />,
    };
  if (kind === "lock")
    return {
      title: "Directive and missions",
      icon: Lock,
      tone: "violet",
      body: <ConfigBody data={data} />,
    };
  if (kind === "reads")
    return {
      title: "Hindsight reads",
      icon: Timer,
      tone: "neutral",
      body: <ReadsBody data={data} />,
    };
  if (kind === "about")
    return {
      title: "About this view",
      icon: Info,
      tone: "neutral",
      body: (
        <AboutBody
          data={data}
          hindsightCalls={ctx.rows.some((row) => row.source === "hindsight")}
        />
      ),
    };
  if (kind === "howto")
    return {
      title: first === "unconfigured" ? "Set up memory" : "First run",
      icon: first === "unconfigured" ? KeyRound : PackageOpen,
      tone: "neutral",
      body: <HowToBody kind={first} bank={ctx.bank} />,
    };
  if (kind === "op") {
    const row = ctx.rows.find((entry) => entry.key === `op-${first}`);
    if (!row) return null;
    const glyph = opGlyph(row.op);
    return {
      title: glyph.label,
      icon: glyph.icon,
      tone: row.ok ? "violet" : "rose",
      body: <OpBody row={row} ctx={ctx} />,
    };
  }
  return null;
}
