import {
  BookOpen,
  Compass,
  Radio,
  ScanLine,
  Swords,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { RoleId } from "../../copy/words";

// One icon for each of the players of the story, and one for the system's own lines.
export const ROLE_ICON: Record<RoleId | "system", LucideIcon> = {
  planner: Compass,
  attacker: Swords,
  referee: ScanLine,
  crowd: Users,
  memory: BookOpen,
  system: Radio,
};
