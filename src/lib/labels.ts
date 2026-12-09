import type { EventType, ItemStatus, Ownership, Role } from "@prisma/client";

export const ITEM_STATUSES = ["IN_USE", "IN_STORAGE", "IN_REPAIR", "RETIRED"] as const satisfies readonly ItemStatus[];
export const ROLES = ["ADMIN", "VIEWER"] as const satisfies readonly Role[];
export const OWNERSHIPS = ["OWNED", "LEASED", "OUTSOURCED"] as const satisfies readonly Ownership[];

export const OWNERSHIP_LABEL: Record<Ownership, string> = {
  OWNED: "Owned",
  LEASED: "Leased",
  OUTSOURCED: "Outsourced",
};

export const STATUS_LABEL: Record<ItemStatus, string> = {
  IN_USE: "In use",
  IN_STORAGE: "In storage",
  IN_REPAIR: "In repair",
  RETIRED: "Retired",
};

export const STATUS_CLASS: Record<ItemStatus, string> = {
  IN_USE: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  IN_STORAGE: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
  IN_REPAIR: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  RETIRED: "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
};

export const EVENT_LABEL: Record<EventType, string> = {
  PURCHASED: "Purchased",
  IMPORTED: "Imported",
  ASSIGNED: "Assigned",
  UNASSIGNED: "Returned",
  MOVED: "Moved",
  REPAIRED: "Repaired",
  STATUS_CHANGED: "Status changed",
  NOTE: "Note",
  ATTACHED: "Attached",
  DETACHED: "Detached",
};

/** "Guayaquil › Caja planta baja" — locations are only unique within their branch. */
export function locationLabel(loc: { name: string; branch: { name: string } } | null | undefined): string | null {
  return loc ? `${loc.branch.name} › ${loc.name}` : null;
}

/** Include for a location with its branch, for use with locationLabel. */
export const locationWithBranch = { include: { branch: { select: { name: true } } } } as const;
