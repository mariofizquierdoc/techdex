import type { Prisma } from "@prisma/client";

/** Relations every timeline query must include. */
export const timelineInclude = {
  person: { select: { name: true } },
  assignment: { select: { jobTitle: true, department: { select: { id: true, name: true } } } },
  location: { select: { name: true } },
  item: { select: { id: true, assetTag: true } },
  createdBy: { select: { name: true } },
} satisfies Prisma.ItemEventInclude;

export const timelineOrder = [{ occurredAt: "desc" }, { createdAt: "desc" }] satisfies Prisma.ItemEventOrderByWithRelationInput[];

type EventWithRelations = Prisma.ItemEventGetPayload<{ include: typeof timelineInclude }>;

/** Shape a stored event for <Timeline>. `withItem` shows the asset tag (person page, dashboard). */
export function toTimelineEvent(e: EventWithRelations, { withItem = false, linkPerson = true } = {}) {
  return {
    id: e.id,
    type: e.type,
    occurredAt: e.occurredAt,
    personId: linkPerson ? e.personId : null,
    personName: e.person?.name ?? null,
    departmentName: e.assignment?.department?.name ?? null,
    jobTitle: e.assignment?.jobTitle ?? null,
    location: e.location?.name ?? null,
    notes: e.notes,
    costCents: e.costCents,
    fromStatus: e.fromStatus,
    toStatus: e.toStatus,
    createdBy: e.createdBy.name,
    item: withItem ? e.item : undefined,
  };
}
