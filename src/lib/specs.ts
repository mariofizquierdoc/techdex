import type { Prisma } from "@prisma/client";

/** Item.specs as ordered [name, value] pairs; ignores anything that isn't a flat string map. */
export function specsEntries(specs: Prisma.JsonValue | null | undefined): [string, string][] {
  if (!specs || typeof specs !== "object" || Array.isArray(specs)) return [];
  return Object.entries(specs).filter((e): e is [string, string] => typeof e[1] === "string");
}

/** "RAM: 16 GB · CPU: i7" — for search, CSV and compact display. */
export function specsText(specs: Prisma.JsonValue | null | undefined): string {
  return specsEntries(specs)
    .map(([k, v]) => `${k}: ${v}`)
    .join(" · ");
}

/** Whether a date (warranty end, renewal) has passed or is within `soonDays` of today. */
export function dueState(date: Date | null | undefined, soonDays: number, now = new Date()) {
  if (!date) return null;
  const days = Math.ceil((date.getTime() - now.getTime()) / 86_400_000);
  if (days < 0) return "expired" as const;
  if (days <= soonDays) return "soon" as const;
  return "ok" as const;
}

/** Warranty state relative to today; "soon" means within 90 days. */
export const warrantyState = (expiresAt: Date | null | undefined, now = new Date()) => dueState(expiresAt, 90, now);
