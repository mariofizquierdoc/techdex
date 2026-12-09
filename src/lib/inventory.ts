import { Prisma, type ItemStatus } from "@prisma/client";
import { db } from "./db";
import type {
  AssignInput,
  ItemInput,
  MoveInput,
  NoteInput,
  RepairInput,
  StatusInput,
  UnassignInput,
} from "./validation";

/** A business-rule violation whose message is safe to show to the user. */
export class DomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DomainError";
  }
}

type Tx = Prisma.TransactionClient;

async function getItemOrThrow(tx: Tx, itemId: string) {
  const item = await tx.item.findUnique({ where: { id: itemId } });
  if (!item) throw new DomainError("Item not found");
  return item;
}

/** The item's current holding period, if any. */
export async function getOpenAssignment(tx: Tx, itemId: string) {
  return tx.assignment.findFirst({ where: { itemId, endedAt: null } });
}

async function assertLocation(tx: Tx, locationId: string | undefined) {
  if (!locationId) return;
  const loc = await tx.location.findUnique({ where: { id: locationId } });
  if (!loc) throw new DomainError("Location not found");
}

/** Status fields on an event: only set when the status actually changes. */
function statusChange(from: ItemStatus, to: ItemStatus) {
  return from === to ? {} : { fromStatus: from, toStatus: to };
}

function itemFields(input: ItemInput) {
  return {
    assetTag: input.assetTag,
    serialNumber: input.serialNumber ?? null,
    categoryId: input.categoryId,
    brand: input.brand ?? null,
    model: input.model ?? null,
    description: input.description,
    specs: input.specs ?? Prisma.DbNull,
    purchasePriceCents: input.purchasePrice ?? null,
    purchasedAt: input.purchasedAt ?? null,
    invoiceNumber: input.invoiceNumber ?? null,
    warrantyExpiresAt: input.warrantyExpiresAt ?? null,
  };
}

/** Creates an item in storage and records its PURCHASED event. */
export async function createItem(input: ItemInput, userId: string) {
  return db.$transaction(async (tx) => {
    await assertLocation(tx, input.locationId);
    const item = await tx.item.create({
      data: {
        ...itemFields(input),
        condition: input.condition ?? null,
        locationId: input.locationId ?? null,
        status: "IN_STORAGE",
      },
    });
    await tx.itemEvent.create({
      data: {
        itemId: item.id,
        type: "PURCHASED",
        occurredAt: input.purchasedAt ?? new Date(),
        locationId: input.locationId ?? null,
        notes: input.condition ?? null,
        toStatus: "IN_STORAGE",
        createdById: userId,
      },
    });
    return item;
  });
}

/** Edits descriptive fields. Status, assignment, location and condition change only through events. */
export async function updateItem(itemId: string, input: Omit<ItemInput, "condition" | "locationId">) {
  return db.$transaction(async (tx) => {
    await getItemOrThrow(tx, itemId);
    return tx.item.update({ where: { id: itemId }, data: itemFields(input as ItemInput) });
  });
}

/**
 * Deletes an item entered by mistake. Once it has any history beyond its PURCHASED event,
 * deleting would erase that history, so the item must be retired instead.
 */
export async function deleteItem(itemId: string) {
  await db.$transaction(async (tx) => {
    await getItemOrThrow(tx, itemId);
    const [assignments, otherEvents] = await Promise.all([
      tx.assignment.count({ where: { itemId } }),
      tx.itemEvent.count({ where: { itemId, type: { not: "PURCHASED" } } }),
    ]);
    if (assignments > 0 || otherEvents > 0) {
      throw new DomainError("This item has history and can't be deleted. Retire it instead.");
    }
    await tx.itemEvent.deleteMany({ where: { itemId } });
    await tx.item.delete({ where: { id: itemId } });
  });
}

/** True when deleteItem would succeed: no assignments and no events besides PURCHASED. */
export async function canDeleteItem(itemId: string) {
  const [assignments, otherEvents] = await Promise.all([
    db.assignment.count({ where: { itemId } }),
    db.itemEvent.count({ where: { itemId, type: { not: "PURCHASED" } } }),
  ]);
  return assignments === 0 && otherEvents === 0;
}

/**
 * Assigns (or reassigns) an item. Any open assignment is closed first, with an UNASSIGNED
 * event for the previous holder. Assigning to the same person again starts a new holding
 * period, which records their new job title / location. The person's current job title is
 * updated to the one given.
 */
export async function assignItem(itemId: string, input: AssignInput, userId: string) {
  return db.$transaction(async (tx) => {
    const item = await getItemOrThrow(tx, itemId);
    if (item.status === "RETIRED") throw new DomainError("Retired items can't be assigned");

    const person = await tx.person.findUnique({ where: { id: input.personId } });
    if (!person) throw new DomainError("Person not found");
    if (!person.active) throw new DomainError(`${person.name} is inactive and can't receive items`);
    await assertLocation(tx, input.locationId);

    const open = await getOpenAssignment(tx, itemId);
    if (open) {
      await tx.assignment.update({ where: { id: open.id }, data: { endedAt: input.occurredAt } });
      await tx.itemEvent.create({
        data: {
          itemId,
          type: "UNASSIGNED",
          occurredAt: input.occurredAt,
          personId: open.personId,
          assignmentId: open.id,
          locationId: open.locationId,
          notes: open.personId === person.id ? "New position recorded" : `Reassigned to ${person.name}`,
          createdById: userId,
        },
      });
    }

    const jobTitle = input.jobTitle ?? null;
    const locationId = input.locationId ?? null;
    const assignment = await tx.assignment.create({
      data: { itemId, personId: person.id, jobTitle, locationId, startedAt: input.occurredAt },
    });

    await tx.itemEvent.create({
      data: {
        itemId,
        type: "ASSIGNED",
        occurredAt: input.occurredAt,
        personId: person.id,
        assignmentId: assignment.id,
        locationId,
        notes: input.notes ?? null,
        ...statusChange(item.status, "IN_USE"),
        createdById: userId,
      },
    });

    if (person.jobTitle !== jobTitle) {
      await tx.person.update({ where: { id: person.id }, data: { jobTitle } });
    }

    return tx.item.update({ where: { id: itemId }, data: { locationId, status: "IN_USE" } });
  });
}

async function unassignInTx(tx: Tx, itemId: string, input: UnassignInput, userId: string) {
  const item = await getItemOrThrow(tx, itemId);
  const open = await getOpenAssignment(tx, itemId);
  if (!open) throw new DomainError("Item isn't assigned to anyone");
  await assertLocation(tx, input.locationId);

  // Without a new location the item stays where it was.
  const locationId = input.locationId ?? item.locationId;

  await tx.assignment.update({ where: { id: open.id }, data: { endedAt: input.occurredAt } });
  await tx.itemEvent.create({
    data: {
      itemId,
      type: "UNASSIGNED",
      occurredAt: input.occurredAt,
      personId: open.personId,
      assignmentId: open.id,
      locationId,
      notes: input.notes ?? null,
      ...statusChange(item.status, input.toStatus),
      createdById: userId,
    },
  });

  return tx.item.update({ where: { id: itemId }, data: { locationId, status: input.toStatus } });
}

/** Takes an item back from its holder and moves it to storage, repair, or retirement. */
export async function unassignItem(itemId: string, input: UnassignInput, userId: string) {
  return db.$transaction((tx) => unassignInTx(tx, itemId, input, userId));
}

/** Moves an unassigned item to another location (e.g. between storerooms). */
export async function moveItem(itemId: string, input: MoveInput, userId: string) {
  return db.$transaction(async (tx) => {
    const item = await getItemOrThrow(tx, itemId);
    if (await getOpenAssignment(tx, itemId)) {
      throw new DomainError("Assigned items move with their holder; reassign it to change its location");
    }
    await assertLocation(tx, input.locationId);
    if (item.locationId === input.locationId) throw new DomainError("Item is already at that location");

    await tx.itemEvent.create({
      data: {
        itemId,
        type: "MOVED",
        occurredAt: input.occurredAt,
        locationId: input.locationId,
        notes: input.notes ?? null,
        createdById: userId,
      },
    });
    return tx.item.update({ where: { id: itemId }, data: { locationId: input.locationId } });
  });
}

/**
 * Changes status. "In use" is only reachable by assigning. Moving an assigned item to
 * storage or retirement returns it from its holder; "in repair" keeps the holder.
 */
export async function changeStatus(itemId: string, input: StatusInput, userId: string) {
  return db.$transaction(async (tx) => {
    const item = await getItemOrThrow(tx, itemId);
    if (input.toStatus === item.status) throw new DomainError("Item already has that status");
    const open = await getOpenAssignment(tx, itemId);
    if (input.toStatus === "IN_USE") {
      if (!open) throw new DomainError("Assign the item to someone to mark it in use");
    } else if (open && input.toStatus !== "IN_REPAIR") {
      return unassignInTx(tx, itemId, { ...input, toStatus: input.toStatus }, userId);
    }

    await tx.itemEvent.create({
      data: {
        itemId,
        type: "STATUS_CHANGED",
        occurredAt: input.occurredAt,
        personId: open?.personId ?? null,
        assignmentId: open?.id ?? null,
        notes: input.notes ?? null,
        ...statusChange(item.status, input.toStatus),
        createdById: userId,
      },
    });
    return tx.item.update({ where: { id: itemId }, data: { status: input.toStatus } });
  });
}

/**
 * Records a repair. If the item was in repair it goes back into use (when assigned)
 * or into storage. An optional new condition replaces the item's condition.
 */
export async function recordRepair(itemId: string, input: RepairInput, userId: string) {
  return db.$transaction(async (tx) => {
    const item = await getItemOrThrow(tx, itemId);
    if (item.status === "RETIRED") throw new DomainError("Retired items can't be repaired");
    const open = await getOpenAssignment(tx, itemId);

    let toStatus: ItemStatus = item.status;
    if (item.status === "IN_REPAIR") toStatus = open ? "IN_USE" : "IN_STORAGE";

    await tx.itemEvent.create({
      data: {
        itemId,
        type: "REPAIRED",
        occurredAt: input.occurredAt,
        personId: open?.personId ?? null,
        assignmentId: open?.id ?? null,
        notes: input.notes,
        costCents: input.cost ?? null,
        ...statusChange(item.status, toStatus),
        createdById: userId,
      },
    });
    return tx.item.update({
      where: { id: itemId },
      data: { status: toStatus, ...(input.condition ? { condition: input.condition } : {}) },
    });
  });
}

/** Adds a free-form note; optionally makes it the item's current condition. */
export async function addNote(itemId: string, input: NoteInput, userId: string) {
  return db.$transaction(async (tx) => {
    const item = await getItemOrThrow(tx, itemId);
    const open = await getOpenAssignment(tx, itemId);
    await tx.itemEvent.create({
      data: {
        itemId,
        type: "NOTE",
        occurredAt: input.occurredAt,
        personId: open?.personId ?? null,
        assignmentId: open?.id ?? null,
        notes: input.notes,
        createdById: userId,
      },
    });
    if (input.setCondition) {
      return tx.item.update({ where: { id: itemId }, data: { condition: input.notes } });
    }
    return item;
  });
}

/** Deactivating someone who still holds items would hide those items' holder; block it. */
export async function setPersonActive(personId: string, active: boolean) {
  if (!active) {
    const held = await db.assignment.count({ where: { personId, endedAt: null } });
    if (held > 0) {
      throw new DomainError(`This person still has ${held} item${held === 1 ? "" : "s"} assigned. Reassign or return them first.`);
    }
  }
  return db.person.update({ where: { id: personId }, data: { active } });
}

export async function deleteCategory(categoryId: string) {
  const used = await db.item.count({ where: { categoryId } });
  if (used > 0) throw new DomainError(`Category is used by ${used} item${used === 1 ? "" : "s"}`);
  await db.category.delete({ where: { id: categoryId } });
}

/** A location referenced by any item, assignment or history event can only be renamed. */
export async function deleteLocation(locationId: string) {
  const [items, assignments, events] = await Promise.all([
    db.item.count({ where: { locationId } }),
    db.assignment.count({ where: { locationId } }),
    db.itemEvent.count({ where: { locationId } }),
  ]);
  if (items + assignments + events > 0) {
    throw new DomainError("Location is used by items or their history and can't be deleted. Rename it instead.");
  }
  await db.location.delete({ where: { id: locationId } });
}
