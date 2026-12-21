import {
  Activity,
  ArrowRightLeft,
  Bug,
  CircleSlash,
  Copy,
  Crosshair,
  Equal,
  Layers,
  ListChecks,
  Repeat,
  ShieldCheck,
  Timer,
  TrendingDown,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import type { Outcome } from "../../types";

// What each outcome looks like next to its words: never colour alone.
export const OUTCOME_ICON: Record<Outcome, LucideIcon> = {
  better: TrendingUp,
  equal: Equal,
  worse: TrendingDown,
  unmeasurable: CircleSlash,
};

const ICONS: Record<string, LucideIcon> = {
  known_failure_modes: Bug,
  failure_detection_rate: Crosshair,
  repeated_failed_approaches: Repeat,
  valid_executable_tests: ListChecks,
  regression_tests_passed: ShieldCheck,
  rounds_required: Timer,
  cross_domain_transfer: ArrowRightLeft,
  redundant_selections: Copy,
  distinct_tests_selected: Layers,
};

export const metricIcon = (key: string): LucideIcon => ICONS[key] ?? Activity;
