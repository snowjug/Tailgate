import {
  Armchair,
  BookmarkPlus,
  Copy,
  Database,
  Eye,
  Flag,
  Gauge,
  Globe,
  Hourglass,
  Landmark,
  PackageX,
  ScanSearch,
  Shapes,
  ShoppingCart,
  Sparkles,
  Users,
  Warehouse,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import type { MemoryOpName } from "../types";
import { domainLabel, sentence } from "./labels";

export interface Glyph {
  icon: LucideIcon;
  label: string;
}

// One clear icon and a one to three word name per failure class of the catalog.
const CLASSES: Record<string, Glyph> = {
  "capacity-overload": { icon: Gauge, label: "Overload" },
  "async-payment-after-reservation-expiry": {
    icon: Hourglass,
    label: "Late payment",
  },
  "duplicate-event": { icon: Copy, label: "Duplicates" },
  "concurrent-allocation": { icon: Users, label: "Double booking" },
  "payment-without-resource": { icon: PackageX, label: "Orphan payment" },
  race: { icon: Flag, label: "Race" },
};

const CLASS_ORDER = Object.keys(CLASSES);

export function classGlyph(failureClass: string): Glyph {
  const known = CLASSES[failureClass];
  if (known) return known;
  const words = failureClass.split("-").filter(Boolean).slice(0, 2).join(" ");
  return {
    icon: Shapes,
    label: words ? sentence(words) : "Other",
  };
}

// Catalog order first, then anything the catalog grows, alphabetically.
export function compareClasses(a: string, b: string): number {
  const first = CLASS_ORDER.indexOf(a);
  const second = CLASS_ORDER.indexOf(b);
  if (first !== -1 || second !== -1)
    return (first === -1 ? 99 : first) - (second === -1 ? 99 : second);
  return a.localeCompare(b);
}

const DOMAINS: Record<string, Glyph> = {
  ecommerce: { icon: ShoppingCart, label: domainLabel("ecommerce") },
  ticketing: { icon: Armchair, label: domainLabel("ticketing") },
  devops: { icon: Workflow, label: "DevOps" },
  banking: { icon: Landmark, label: domainLabel("banking") },
  logistics: { icon: Warehouse, label: domainLabel("logistics") },
};

const DOMAIN_ORDER = Object.keys(DOMAINS);

export function domainGlyph(domain: string): Glyph {
  return DOMAINS[domain] ?? { icon: Globe, label: domainLabel(domain) };
}

export function compareDomains(a: string, b: string): number {
  const first = DOMAIN_ORDER.indexOf(a);
  const second = DOMAIN_ORDER.indexOf(b);
  if (first !== -1 || second !== -1)
    return (first === -1 ? 99 : first) - (second === -1 ? 99 : second);
  return a.localeCompare(b);
}

export type OpTone = "neutral" | "violet" | "cyan" | "blend";

export interface OpGlyph extends Glyph {
  tone: OpTone;
}

const OPS: Record<MemoryOpName, OpGlyph> = {
  create_bank: { icon: Database, label: "Create bank", tone: "neutral" },
  retain: { icon: BookmarkPlus, label: "Retain", tone: "violet" },
  recall: { icon: ScanSearch, label: "Recall", tone: "cyan" },
  reflect: { icon: Sparkles, label: "Reflect", tone: "blend" },
  overview: { icon: Eye, label: "Read bank", tone: "neutral" },
};

export function opGlyph(op: MemoryOpName): OpGlyph {
  return OPS[op];
}
