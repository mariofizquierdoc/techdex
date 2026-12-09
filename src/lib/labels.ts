import type { EventType, ItemStatus, Ownership, Role, ServiceEventType, ServiceStatus, ServiceType } from "@prisma/client";

export const ITEM_STATUSES = ["IN_USE", "IN_STORAGE", "IN_REPAIR", "RETIRED"] as const satisfies readonly ItemStatus[];
export const ROLES = ["ADMIN", "VIEWER"] as const satisfies readonly Role[];
export const OWNERSHIPS = ["OWNED", "LEASED", "OUTSOURCED"] as const satisfies readonly Ownership[];

export const SERVICE_TYPES = [
  "MOBILE_LINE",
  "LANDLINE",
  "PBX",
  "INTERNET",
  "LICENSE",
  "DOMAIN",
  "SSL",
  "HOSTING",
  "PRINTER_LEASE",
  "OTHER",
] as const satisfies readonly ServiceType[];

export const SERVICE_TYPE_LABEL: Record<ServiceType, string> = {
  MOBILE_LINE: "Mobile line",
  LANDLINE: "Landline",
  PBX: "PBX contract",
  INTERNET: "Internet link",
  LICENSE: "Licence",
  DOMAIN: "Domain",
  SSL: "SSL certificate",
  HOSTING: "Hosting",
  PRINTER_LEASE: "Printer lease",
  OTHER: "Other",
};

export const SERVICE_STATUSES = ["ACTIVE", "TO_REPLACE", "TO_CANCEL", "CANCELLED"] as const satisfies readonly ServiceStatus[];

export const SERVICE_STATUS_LABEL: Record<ServiceStatus, string> = {
  ACTIVE: "Active",
  TO_REPLACE: "To replace",
  TO_CANCEL: "To cancel",
  CANCELLED: "Cancelled",
};

export const SERVICE_STATUS_CLASS: Record<ServiceStatus, string> = {
  ACTIVE: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  TO_REPLACE: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  TO_CANCEL: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300",
  CANCELLED: "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
};

export const SERVICE_EVENT_LABEL: Record<ServiceEventType, string> = {
  CREATED: "Created",
  IMPORTED: "Imported",
  HOLDER_CHANGED: "Holder changed",
  COST_CHANGED: "Price changed",
  RENEWED: "Renewed",
  STATUS_CHANGED: "Status changed",
  NOTE: "Note",
};

/** Billing period choices: months per period (0 = one-off). */
export const BILLING_PERIODS: [number, string][] = [
  [1, "Monthly"],
  [3, "Quarterly"],
  [12, "Yearly"],
  [24, "Every 2 years"],
  [36, "Every 3 years"],
  [48, "Every 4 years"],
  [0, "One-off"],
];

export function billingLabel(months: number | null | undefined): string {
  if (!months) return "One-off";
  return BILLING_PERIODS.find(([m]) => m === months)?.[1] ?? `Every ${months} months`;
}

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
