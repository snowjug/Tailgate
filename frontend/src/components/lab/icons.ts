import {
  Activity,
  ArrowRightLeft,
  Bug,
  Copy,
  Crosshair,
  Layers,
  ListChecks,
  Repeat,
  ShieldCheck,
  Timer,
  type LucideIcon,
} from "lucide-react";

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
