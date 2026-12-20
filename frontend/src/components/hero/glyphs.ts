import {
  Armchair,
  ArrowLeftRight,
  Atom,
  Banknote,
  Clock,
  Compass,
  Copy,
  CopyMinus,
  Gauge,
  GitBranch,
  KeyRound,
  Landmark,
  ListOrdered,
  Lock,
  Package,
  Rocket,
  Scale,
  ServerCog,
  ShieldCheck,
  ShoppingCart,
  Shuffle,
  Swords,
  Ticket,
  TriangleAlert,
  Truck,
  Undo2,
  Users,
  Warehouse,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import type { GlyphIcon } from "../../lib/scene";

// One icon set, one stroke style (lucide, 2 px round). Icons are the vocabulary of the scene:
// a failure class, a countermeasure and a world each have exactly one.
export const GLYPH_ICON: Record<GlyphIcon, LucideIcon> = {
  gauge: Gauge,
  clock: Clock,
  copy: Copy,
  users: Users,
  banknote: Banknote,
  shuffle: Shuffle,
  alert: TriangleAlert,
};

export const COUNTERMEASURE_ICON: Record<string, LucideIcon> = {
  waiting_queue: ListOrdered,
  capacity_increase: ServerCog,
  reservation_validation: ShieldCheck,
  payment_reconciliation: Scale,
  state_transition_rules: Workflow,
  idempotency_keys: KeyRound,
  dedupe_events: CopyMinus,
  atomic_reservation_updates: Atom,
  atomic_seat_updates: Atom,
  compensating_refund: Undo2,
  lease_validation: ShieldCheck,
  deploy_reconciliation: Scale,
  release_state_machine: Workflow,
  atomic_environment_lock: Lock,
  compensating_unpublish: Undo2,
  hold_validation: ShieldCheck,
  settlement_reconciliation: Scale,
  ledger_state_machine: Workflow,
  atomic_ledger_update: Atom,
  compensating_reversal: Undo2,
  slot_validation: ShieldCheck,
  pickup_reconciliation: Scale,
  shipment_state_machine: Workflow,
  atomic_stock_update: Atom,
  compensating_backorder: Undo2,
};

export const WORLD_ICONS: Record<string, [LucideIcon, LucideIcon]> = {
  ecommerce: [ShoppingCart, Package],
  ticketing: [Armchair, Ticket],
  devops: [GitBranch, Rocket],
  banking: [Landmark, ArrowLeftRight],
  logistics: [Warehouse, Truck],
};

export const STRATEGIST_ICON = Compass;
export const NEMESIS_ICON = Swords;

export function countermeasureIcon(id: string): LucideIcon {
  return COUNTERMEASURE_ICON[id] ?? ShieldCheck;
}

export function worldIcons(domain: string): [LucideIcon, LucideIcon] {
  return WORLD_ICONS[domain] ?? WORLD_ICONS.ecommerce;
}
