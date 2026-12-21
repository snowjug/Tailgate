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
import { DRAWER } from "../../copy/vault";
import type { ViewMode } from "../../copy/view";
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
import {
  PlainAboutBody,
  PlainDomainBody,
  PlainHowTo,
  PlainLessonBody,
  PlainObservationBody,
  PlainRuleBody,
  PlainTestBody,
} from "./plainBodies";
import { situationLabel, testLabel } from "./words";

type Tone = "violet" | "cyan" | "emerald" | "rose" | "neutral";

export interface DetailContext {
  data: VaultData | null;
  bank: string | null;
  rows: OpRow[];
  view: RunView | null;
  // Which words the details speak.
  lang: ViewMode;
  onSelect: (key: string) => void;
  onOpenStep?: (target: StepTarget) => void;
}

export interface Described {
  title: string;
  icon: LucideIcon;
  tone: Tone;
  body: ReactNode;
  // The whole sheet is technical details (the Plain view opens one only from a technical section).
  technical?: boolean;
}

// Everything the drawer can show, chosen by the key of the node that was opened.
export function describeSelection(
  key: string,
  ctx: DetailContext,
): Described | null {
  const [kind, first = "", second = ""] = key.split(":");
  const data = ctx.data;
  const plain = ctx.lang === "plain";
  if (kind === "lesson") {
    const lesson = data?.lessons.find((item) => item.id === first);
    return lesson
      ? {
          title: plain ? DRAWER.lesson : "Lesson",
          icon: BookOpen,
          tone: "violet",
          body: plain ? (
            <PlainLessonBody lesson={lesson} ctx={ctx} />
          ) : (
            <LessonBody lesson={lesson} ctx={ctx} />
          ),
        }
      : null;
  }
  if (kind === "obs") {
    const item = data?.observations.find((entry) => entry.id === first);
    return item
      ? {
          title: plain ? DRAWER.pattern : "Observation",
          icon: Sparkles,
          tone: "cyan",
          body: plain ? (
            <PlainObservationBody item={item} ctx={ctx} />
          ) : (
            <ObservationBody item={item} ctx={ctx} />
          ),
        }
      : null;
  }
  if (kind === "test")
    return {
      title: testLabel(ctx.lang, second),
      icon: FlaskConical,
      tone: "emerald",
      body: plain ? (
        <PlainTestBody failureClass={first} testId={second} ctx={ctx} />
      ) : (
        <TestBody failureClass={first} testId={second} ctx={ctx} />
      ),
    };
  if (kind === "tile")
    return {
      title: plain
        ? situationLabel("plain", second)
        : domainGlyph(second).label,
      icon: domainGlyph(second).icon,
      tone: "neutral",
      body: plain ? (
        <PlainDomainBody failureClass={first} domain={second} ctx={ctx} />
      ) : (
        <DomainBody failureClass={first} domain={second} ctx={ctx} />
      ),
    };
  if (kind === "lock")
    return {
      title: plain ? DRAWER.rule : "Directive and missions",
      icon: Lock,
      tone: "violet",
      body: plain ? <PlainRuleBody data={data} /> : <ConfigBody data={data} />,
    };
  if (kind === "reads")
    return {
      title: "Hindsight reads",
      icon: Timer,
      tone: "neutral",
      body: <ReadsBody data={data} />,
      technical: true,
    };
  if (kind === "about") {
    const hindsightCalls = ctx.rows.some((row) => row.source === "hindsight");
    return {
      title: plain ? DRAWER.about : "About this view",
      icon: Info,
      tone: "neutral",
      body: plain ? (
        <PlainAboutBody data={data} hindsightCalls={hindsightCalls} />
      ) : (
        <AboutBody data={data} hindsightCalls={hindsightCalls} />
      ),
    };
  }
  if (kind === "howto") {
    const unconfigured = first === "unconfigured";
    return {
      title: plain
        ? unconfigured
          ? DRAWER.setup
          : DRAWER.empty
        : unconfigured
          ? "Set up memory"
          : "First run",
      icon: unconfigured ? KeyRound : PackageOpen,
      tone: "neutral",
      body: plain ? (
        <PlainHowTo kind={first} bank={ctx.bank} />
      ) : (
        <HowToBody kind={first} bank={ctx.bank} />
      ),
    };
  }
  if (kind === "op") {
    const row = ctx.rows.find((entry) => entry.key === `op-${first}`);
    if (!row) return null;
    const glyph = opGlyph(row.op);
    return {
      title: glyph.label,
      icon: glyph.icon,
      tone: row.ok ? "violet" : "rose",
      body: <OpBody row={row} ctx={ctx} />,
      technical: true,
    };
  }
  return null;
}
