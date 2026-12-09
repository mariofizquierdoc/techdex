import { Prisma, type Item, type ItemStatus } from "@prisma/client";
import { db } from "./db";
import type {
  AssignInput,
  AttachInput,
  DetachInput,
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

/** Events that only record how an item entered the inventory; an item with nothing else can be deleted. */
const ORIGIN_EVENTS = ["PURCHASED", "IMPORTED"] as const;

async function getItemOrThrow(tx: Tx, itemId: string) {
  const item = await tx.item.findUnique({ where: { id: itemId } });
  if (!item) throw new DomainError("Equipo no encontrado");
  return item;
}

/** The item's current holding period, if any. */
export async function getOpenAssignment(tx: Tx, itemId: string) {
  return tx.assignment.findFirst({ where: { itemId, endedAt: null } });
}

async function assertLocation(tx: Tx, locationId: string | undefined | null) {
  if (!locationId) return;
  const loc = await tx.location.findUnique({ where: { id: locationId } });
  if (!loc) throw new DomainError("Ubicación no encontrada");
}

async function assertContract(tx: Tx, contractId: string | undefined | null) {
  if (contractId && !(await tx.service.findUnique({ where: { id: contractId }, select: { id: true } }))) {
    throw new DomainError("Contrato no encontrado");
  }
}

/** Status fields on an event: only set when the status actually changes. */
function statusChange(from: ItemStatus, to: ItemStatus) {
  return from === to ? {} : { fromStatus: from, toStatus: to };
}

/** Items attached to a PC must be detached before being handled on their own. */
function assertNotAttached(item: Item, action: string) {
  if (item.attachedToId) throw new DomainError(`Este equipo está vinculado a otro; desvincúlelo antes de ${action}`);
}

async function attachedChildren(tx: Tx, itemId: string) {
  return tx.item.findMany({ where: { attachedToId: itemId, status: { not: "RETIRED" } }, orderBy: { assetTag: "asc" } });
}

// ---------- Asset tags ----------

/** Next free tag for the category, e.g. "LT-0007". Skips numbers already taken by hand-typed tags. */
export async function nextAssetTag(tx: Tx, categoryId: string) {
  for (;;) {
    const cat = await tx.category.update({ where: { id: categoryId }, data: { tagCounter: { increment: 1 } } });
    const tag = `${cat.prefix}-${String(cat.tagCounter).padStart(4, "0")}`;
    if (!(await tx.item.findUnique({ where: { assetTag: tag }, select: { id: true } }))) return tag;
  }
}

// ---------- Create / edit / delete ----------

function itemFields(input: ItemInput) {
  return {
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
    ownership: input.ownership,
    // A contract only makes sense for items the company doesn't own.
    contractId: input.ownership === "OWNED" ? null : (input.contractId ?? null),
  };
}

/** How an item came to be tracked: bought (default) or brought in by the spreadsheet importer. */
export type ItemOrigin = { type: "PURCHASED" } | { type: "IMPORTED"; occurredAt: Date; notes: string };

/** Creates an item in storage and records its origin event. A blank asset tag is generated. */
export async function createItem(input: ItemInput, userId: string, origin: ItemOrigin = { type: "PURCHASED" }) {
  return db.$transaction(async (tx) => {
    await assertLocation(tx, input.locationId);
    if (!(await tx.category.findUnique({ where: { id: input.categoryId } }))) throw new DomainError("Categoría no encontrada");
    await assertContract(tx, input.contractId);
    const assetTag = input.assetTag ?? (await nextAssetTag(tx, input.categoryId));
    const item = await tx.item.create({
      data: {
        ...itemFields(input),
        assetTag,
        condition: input.condition ?? null,
        locationId: input.locationId ?? null,
        status: "IN_STORAGE",
      },
    });
    await tx.itemEvent.create({
      data: {
        itemId: item.id,
        type: origin.type,
        occurredAt: origin.type === "IMPORTED" ? origin.occurredAt : (input.purchasedAt ?? new Date()),
        locationId: input.locationId ?? null,
        notes: origin.type === "IMPORTED" ? origin.notes : (input.condition ?? null),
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
    await assertContract(tx, input.contractId);
    return tx.item.update({
      where: { id: itemId },
      data: { ...itemFields(input as ItemInput), ...(input.assetTag ? { assetTag: input.assetTag } : {}) },
    });
  });
}

async function deletionBlocker(tx: Tx | typeof db, itemId: string) {
  const [assignments, otherEvents, links] = await Promise.all([
    tx.assignment.count({ where: { itemId } }),
    tx.itemEvent.count({ where: { itemId, type: { notIn: [...ORIGIN_EVENTS] } } }),
    tx.item.count({ where: { OR: [{ attachedToId: itemId }, { id: itemId, attachedToId: { not: null } }] } }),
  ]);
  if (assignments > 0 || otherEvents > 0) return "Este equipo tiene historial y no se puede eliminar. Dele de baja en su lugar.";
  if (links > 0) return "Primero desvincule los equipos vinculados a este.";
  return null;
}

/**
 * Deletes an item entered by mistake. Once it has any history beyond how it entered the
 * inventory, deleting would erase that history, so the item must be retired instead.
 */
export async function deleteItem(itemId: string) {
  await db.$transaction(async (tx) => {
    await getItemOrThrow(tx, itemId);
    const blocker = await deletionBlocker(tx, itemId);
    if (blocker) throw new DomainError(blocker);
    await tx.itemEvent.deleteMany({ where: { itemId } });
    await tx.item.delete({ where: { id: itemId } });
  });
}

/** True when deleteItem would succeed. */
export async function canDeleteItem(itemId: string) {
  return (await deletionBlocker(db, itemId)) === null;
}

// ---------- Per-item steps (shared by an item and the items attached to it) ----------

type Target = { personId: string; departmentId?: undefined } | { personId?: undefined; departmentId: string };

type AssignStep = {
  target: Target;
  jobTitle: string | null;
  locationId: string | null;
  occurredAt: Date;
  notes: string | null;
};

/** Closes any open assignment and opens a new one for the target. */
async function assignStep(tx: Tx, item: Item, step: AssignStep, userId: string, replacedNote: string) {
  const open = await getOpenAssignment(tx, item.id);
  if (open) {
    await tx.assignment.update({ where: { id: open.id }, data: { endedAt: step.occurredAt } });
    await tx.itemEvent.create({
      data: {
        itemId: item.id,
        type: "UNASSIGNED",
        occurredAt: step.occurredAt,
        personId: open.personId,
        assignmentId: open.id,
        locationId: open.locationId,
        notes: replacedNote,
        createdById: userId,
      },
    });
  }

  const assignment = await tx.assignment.create({
    data: {
      itemId: item.id,
      personId: step.target.personId ?? null,
      departmentId: step.target.departmentId ?? null,
      jobTitle: step.target.personId ? step.jobTitle : null,
      locationId: step.locationId,
      startedAt: step.occurredAt,
    },
  });
  await tx.itemEvent.create({
    data: {
      itemId: item.id,
      type: "ASSIGNED",
      occurredAt: step.occurredAt,
      personId: step.target.personId ?? null,
      assignmentId: assignment.id,
      locationId: step.locationId,
      notes: step.notes,
      ...statusChange(item.status, "IN_USE"),
      createdById: userId,
    },
  });
  return tx.item.update({ where: { id: item.id }, data: { locationId: step.locationId, status: "IN_USE" } });
}

type ReturnStep = { toStatus: Exclude<ItemStatus, "IN_USE">; locationId?: string | null; occurredAt: Date; notes: string | null };

/**
 * Ends any assignment and puts the item into toStatus. Without a new location the item stays
 * where it is. Writes UNASSIGNED when it was held, otherwise STATUS_CHANGED if anything changed.
 */
async function returnStep(tx: Tx, item: Item, step: ReturnStep, userId: string) {
  const open = await getOpenAssignment(tx, item.id);
  const locationId = step.locationId ?? item.locationId;

  if (open) {
    await tx.assignment.update({ where: { id: open.id }, data: { endedAt: step.occurredAt } });
    await tx.itemEvent.create({
      data: {
        itemId: item.id,
        type: "UNASSIGNED",
        occurredAt: step.occurredAt,
        personId: open.personId,
        assignmentId: open.id,
        locationId,
        notes: step.notes,
        ...statusChange(item.status, step.toStatus),
        createdById: userId,
      },
    });
  } else if (item.status !== step.toStatus || item.locationId !== locationId) {
    await tx.itemEvent.create({
      data: {
        itemId: item.id,
        type: item.status !== step.toStatus ? "STATUS_CHANGED" : "MOVED",
        occurredAt: step.occurredAt,
        locationId,
        notes: step.notes,
        ...statusChange(item.status, step.toStatus),
        createdById: userId,
      },
    });
  } else {
    return item;
  }
  return tx.item.update({ where: { id: item.id }, data: { locationId, status: step.toStatus } });
}

async function moveStep(tx: Tx, item: Item, locationId: string, occurredAt: Date, notes: string | null, userId: string) {
  if (item.locationId === locationId) return item;
  await tx.itemEvent.create({
    data: { itemId: item.id, type: "MOVED", occurredAt, locationId, notes, createdById: userId },
  });
  return tx.item.update({ where: { id: item.id }, data: { locationId } });
}

/** Note written on attached items when they follow their parent. */
const followNote = (parent: Item) => `Con ${parent.assetTag}`;

// ---------- Assignment ----------

/**
 * Assigns (or reassigns) an item to a person or a department. Any open assignment is closed
 * first. Assigning to the same holder again starts a new holding period, which records a new
 * job title / location. For a person, their current job title is updated to the one given.
 * Attached items follow.
 */
export async function assignItem(itemId: string, input: AssignInput, userId: string) {
  return db.$transaction(async (tx) => {
    const item = await getItemOrThrow(tx, itemId);
    assertNotAttached(item, "asignarlo");
    if (item.status === "RETIRED") throw new DomainError("Los equipos dados de baja no se pueden asignar");
    await assertLocation(tx, input.locationId);

    let target: Target;
    let holderName: string;
    if (input.personId && !input.departmentId) {
      const person = await tx.person.findUnique({ where: { id: input.personId } });
      if (!person) throw new DomainError("Persona no encontrada");
      if (!person.active) throw new DomainError(`${person.name} está inactiva y no puede recibir equipos`);
      target = { personId: person.id };
      holderName = person.name;
      const jobTitle = input.jobTitle ?? null;
      if (person.jobTitle !== jobTitle) await tx.person.update({ where: { id: person.id }, data: { jobTitle } });
    } else if (input.departmentId && !input.personId) {
      const dept = await tx.department.findUnique({ where: { id: input.departmentId } });
      if (!dept) throw new DomainError("Departamento no encontrado");
      target = { departmentId: dept.id };
      holderName = dept.name;
    } else {
      throw new DomainError("Elija una persona o un departamento");
    }

    const open = await getOpenAssignment(tx, itemId);
    const sameHolder =
      !!open && (open.personId ?? null) === (target.personId ?? null) && (open.departmentId ?? null) === (target.departmentId ?? null);
    const replacedNote = sameHolder ? "Nuevo cargo registrado" : `Reasignado a ${holderName}`;

    const step: AssignStep = {
      target,
      jobTitle: input.jobTitle ?? null,
      locationId: input.locationId ?? null,
      occurredAt: input.occurredAt,
      notes: input.notes ?? null,
    };
    const updated = await assignStep(tx, item, step, userId, replacedNote);
    for (const child of await attachedChildren(tx, itemId)) {
      await assignStep(tx, child, { ...step, notes: followNote(item) }, userId, replacedNote);
    }
    return updated;
  });
}

async function unassignInTx(tx: Tx, itemId: string, input: UnassignInput, userId: string) {
  const item = await getItemOrThrow(tx, itemId);
  assertNotAttached(item, "devolverlo");
  if (!(await getOpenAssignment(tx, itemId))) throw new DomainError("El equipo no está asignado a nadie");
  await assertLocation(tx, input.locationId);

  const step: ReturnStep = { toStatus: input.toStatus, locationId: input.locationId, occurredAt: input.occurredAt, notes: input.notes ?? null };
  const updated = await returnStep(tx, item, step, userId);
  for (const child of await attachedChildren(tx, itemId)) {
    await returnStep(tx, child, { ...step, locationId: updated.locationId, notes: followNote(item) }, userId);
  }
  return updated;
}

/** Takes an item back from its holder and moves it to storage, repair, or retirement. Attached items follow. */
export async function unassignItem(itemId: string, input: UnassignInput, userId: string) {
  return db.$transaction((tx) => unassignInTx(tx, itemId, input, userId));
}

/** Moves an unassigned item to another location (e.g. between storerooms). Attached items follow. */
export async function moveItem(itemId: string, input: MoveInput, userId: string) {
  return db.$transaction(async (tx) => {
    const item = await getItemOrThrow(tx, itemId);
    assertNotAttached(item, "moverlo");
    if (await getOpenAssignment(tx, itemId)) {
      throw new DomainError("Los equipos asignados se mueven con su responsable; reasígnelo para cambiar su ubicación");
    }
    await assertLocation(tx, input.locationId);
    if (item.locationId === input.locationId) throw new DomainError("El equipo ya está en esa ubicación");

    const updated = await moveStep(tx, item, input.locationId, input.occurredAt, input.notes ?? null, userId);
    for (const child of await attachedChildren(tx, itemId)) {
      await moveStep(tx, child, input.locationId, input.occurredAt, followNote(item), userId);
    }
    return updated;
  });
}

/**
 * Changes status. "In use" is only reachable by assigning. Moving an item to storage or
 * retirement returns it from its holder, and attached items follow. "In repair" keeps the
 * holder and doesn't affect attached items (the monitor stays on the desk).
 */
export async function changeStatus(itemId: string, input: StatusInput, userId: string) {
  return db.$transaction(async (tx) => {
    const item = await getItemOrThrow(tx, itemId);
    if (input.toStatus === item.status) throw new DomainError("El equipo ya tiene ese estado");
    const repairOnly = input.toStatus === "IN_REPAIR" || item.status === "IN_REPAIR";
    if (!repairOnly) assertNotAttached(item, "cambiar su estado");

    const open = await getOpenAssignment(tx, itemId);
    if (input.toStatus === "IN_USE") {
      if (!open) throw new DomainError("Asigne el equipo a alguien para marcarlo en uso");
    } else if (input.toStatus !== "IN_REPAIR") {
      if (open) return unassignInTx(tx, itemId, { ...input, toStatus: input.toStatus }, userId);
      const step: ReturnStep = { toStatus: input.toStatus, occurredAt: input.occurredAt, notes: input.notes ?? null };
      const updated = await returnStep(tx, item, step, userId);
      for (const child of await attachedChildren(tx, itemId)) {
        await returnStep(tx, child, { ...step, notes: followNote(item) }, userId);
      }
      return updated;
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

// ---------- Attach / detach ----------

/**
 * Attaches an item (monitor, UPS…) to another (the PC). The attached item takes the PC's
 * holder, location and status, and follows it from then on. One level only.
 */
export async function attachItem(childId: string, input: AttachInput, userId: string) {
  return db.$transaction(async (tx) => {
    if (childId === input.parentId) throw new DomainError("Un equipo no puede vincularse a sí mismo");
    const child = await getItemOrThrow(tx, childId);
    const parent = await getItemOrThrow(tx, input.parentId);
    if (child.attachedToId) throw new DomainError(`${child.assetTag} ya está vinculado a otro equipo`);
    if (parent.attachedToId) throw new DomainError(`${parent.assetTag} está vinculado a otro equipo`);
    if (await tx.item.count({ where: { attachedToId: childId } })) {
      throw new DomainError(`${child.assetTag} tiene equipos vinculados y no puede vincularse a otro`);
    }
    if (child.status === "RETIRED" || parent.status === "RETIRED") throw new DomainError("Los equipos dados de baja no se pueden vincular");

    // Take the parent's holder, location and status.
    const open = await getOpenAssignment(tx, parent.id);
    const note = `Vinculado a ${parent.assetTag}`;
    let updated: Item;
    if (open) {
      const target: Target = open.personId ? { personId: open.personId } : { departmentId: open.departmentId! };
      updated = await assignStep(
        tx,
        child,
        { target, jobTitle: open.jobTitle, locationId: parent.locationId, occurredAt: input.occurredAt, notes: note },
        userId,
        note,
      );
      // A PC that is in repair keeps its holder; the attached item stays in use with them.
    } else {
      const toStatus = parent.status as ReturnStep["toStatus"];
      updated = await returnStep(tx, child, { toStatus, locationId: parent.locationId, occurredAt: input.occurredAt, notes: note }, userId);
    }

    await tx.itemEvent.createMany({
      data: [
        { itemId: childId, type: "ATTACHED", occurredAt: input.occurredAt, notes: [note, input.notes].filter(Boolean).join(". "), createdById: userId },
        { itemId: parent.id, type: "ATTACHED", occurredAt: input.occurredAt, notes: `${child.assetTag} vinculado`, createdById: userId },
      ],
    });
    return tx.item.update({ where: { id: updated.id }, data: { attachedToId: parent.id } });
  });
}

/** Detaches an item; it keeps its current holder and location and is handled on its own from now on. */
export async function detachItem(childId: string, input: DetachInput, userId: string) {
  return db.$transaction(async (tx) => {
    const child = await getItemOrThrow(tx, childId);
    if (!child.attachedToId) throw new DomainError("Este equipo no está vinculado a nada");
    const parent = await getItemOrThrow(tx, child.attachedToId);
    await tx.itemEvent.createMany({
      data: [
        { itemId: childId, type: "DETACHED", occurredAt: input.occurredAt, notes: [`Desvinculado de ${parent.assetTag}`, input.notes].filter(Boolean).join(". "), createdById: userId },
        { itemId: parent.id, type: "DETACHED", occurredAt: input.occurredAt, notes: `${child.assetTag} desvinculado`, createdById: userId },
      ],
    });
    return tx.item.update({ where: { id: childId }, data: { attachedToId: null } });
  });
}

// ---------- Repair / notes ----------

/**
 * Records a repair. If the item was in repair it goes back into use (when assigned)
 * or into storage. An optional new condition replaces the item's condition.
 */
export async function recordRepair(itemId: string, input: RepairInput, userId: string) {
  return db.$transaction(async (tx) => {
    const item = await getItemOrThrow(tx, itemId);
    if (item.status === "RETIRED") throw new DomainError("Los equipos dados de baja no se pueden reparar");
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

// ---------- People and reference lists ----------

/** Deactivating someone who still holds items would hide those items' holder; block it. */
export async function setPersonActive(personId: string, active: boolean) {
  if (!active) {
    const held = await db.assignment.count({ where: { personId, endedAt: null } });
    if (held > 0) {
      throw new DomainError(`Esta persona aún tiene ${held} equipo${held === 1 ? "" : "s"} asignado${held === 1 ? "" : "s"}. Reasígnelos o devuélvalos primero.`);
    }
  }
  return db.person.update({ where: { id: personId }, data: { active } });
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export async function deleteCategory(categoryId: string) {
  const used = await db.item.count({ where: { categoryId } });
  if (used > 0) throw new DomainError(`La categoría está en uso por ${plural(used, "equipo")}`);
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
    throw new DomainError("La ubicación está en uso por equipos o su historial y no se puede eliminar. Cámbiele el nombre en su lugar.");
  }
  await db.location.delete({ where: { id: locationId } });
}

/** Number of records using a department; it can only be deleted when this is 0. */
export async function departmentUsage(departmentId: string) {
  const [people, assignments, services, serviceEvents] = await Promise.all([
    db.person.count({ where: { departmentId } }),
    db.assignment.count({ where: { departmentId } }),
    db.service.count({ where: { departmentId } }),
    db.serviceEvent.count({ where: { departmentId } }),
  ]);
  return people + assignments + services + serviceEvents;
}

export async function deleteDepartment(departmentId: string) {
  if ((await departmentUsage(departmentId)) > 0) {
    throw new DomainError("El departamento está en uso por personas, equipos o servicios y no se puede eliminar. Cámbiele el nombre en su lugar.");
  }
  await db.department.delete({ where: { id: departmentId } });
}

/** Number of records using a branch; it can only be deleted when this is 0. */
export async function branchUsage(branchId: string) {
  const [locations, people, services] = await Promise.all([
    db.location.count({ where: { branchId } }),
    db.person.count({ where: { branchId } }),
    db.service.count({ where: { branchId } }),
  ]);
  return locations + people + services;
}

export async function deleteBranch(branchId: string) {
  if ((await branchUsage(branchId)) > 0) {
    throw new DomainError("La sucursal tiene ubicaciones, personas o servicios y no se puede eliminar. Cámbiele el nombre en su lugar.");
  }
  await db.branch.delete({ where: { id: branchId } });
}
