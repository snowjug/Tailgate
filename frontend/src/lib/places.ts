import {
  BookOpen,
  FlaskConical,
  GitBranch,
  Layers,
  Swords,
  type LucideIcon,
} from "lucide-react";
import type { Screen } from "../types";

// The five places of the one world. `name` is the long name (an accessible name, the page title
// and what a command says); `short` is the word under the dock's icon.
export interface Place {
  id: Screen;
  name: string;
  short: string;
  icon: LucideIcon;
}

export const PLACES: Place[] = [
  { id: "studio", name: "Decision Studio", short: "Studio", icon: Layers },
  { id: "arena", name: "Simulation Arena", short: "Arena", icon: GitBranch },
  { id: "battle", name: "Battle Room", short: "Battle", icon: Swords },
  { id: "vault", name: "Memory Vault", short: "Vault", icon: BookOpen },
  { id: "lab", name: "Intelligence Lab", short: "Lab", icon: FlaskConical },
];

export const placeOf = (id: Screen): Place =>
  PLACES.find((place) => place.id === id) ?? PLACES[0];

export const indexOfPlace = (id: Screen): number =>
  PLACES.findIndex((place) => place.id === id);
