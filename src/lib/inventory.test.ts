import { beforeEach, describe, expect, it } from "vitest";
import { db } from "./db";
import {
  DomainError,
  addNote,
  assignItem,
  canDeleteItem,
  changeStatus,
  createItem,
  deleteItem,
  deleteLocation,
  moveItem,
  recordRepair,
  setPersonActive,
  unassignItem,
} from "./inventory";
import { itemSchema } from "./validation";

let userId: string;
let categoryId: string;
let hq: string;
let remote: string;
let storeroom: string;

const d = (iso: string) => new Date(`${iso}T12:00:00`);

async function newItem(tag = "LT-1", extra: Record<string, string> = {}) {
  return createItem(
    itemSchema.parse({
      assetTag: tag,
      categoryId,
      description: "Laptop",
      condition: "New",
      purchasedAt: "2026-01-10",
      purchasePrice: "999.99",
      ...extra,
    }),
    userId,
  );
}

async function events(itemId: string) {
  return db.itemEvent.findMany({ where: { itemId }, orderBy: [{ occurredAt: "asc" }, { createdAt: "asc" }] });
}

async function assignments(itemId: string) {
  return db.assignment.findMany({ where: { itemId }, orderBy: [{ startedAt: "asc" }, { createdAt: "asc" }] });
}

const person = (name: string, extra: { active?: boolean; jobTitle?: string } = {}) =>
  db.person.create({ data: { name, email: `${name.toLowerCase()}@x.com`, ...extra } });

beforeEach(async () => {
  await db.itemEvent.deleteMany();
  await db.assignment.deleteMany();
  await db.item.deleteMany();
  await db.person.deleteMany();
  await db.category.deleteMany();
  await db.location.deleteMany();
  await db.user.deleteMany();
  userId = (await db.user.create({ data: { email: "a@x.com", name: "A", passwordHash: "x", role: "ADMIN" } })).id;
  categoryId = (await db.category.create({ data: { name: "Laptop" } })).id;
  [hq, remote, storeroom] = await Promise.all(
    ["HQ", "Remote", "Storeroom"].map(async (name) => (await db.location.create({ data: { name } })).id),
  );
});

describe("createItem", () => {
  it("stores the item in storage with its details and writes a PURCHASED event dated at purchase", async () => {
    const item = await newItem("LT-1", {
      locationId: storeroom,
      specs: JSON.stringify({ RAM: "16 GB" }),
      invoiceNumber: "INV-1",
      warrantyExpiresAt: "2028-01-10",
    });
    expect(item).toMatchObject({
      status: "IN_STORAGE",
      purchasePriceCents: 99999,
      condition: "New",
      locationId: storeroom,
      specs: { RAM: "16 GB" },
      invoiceNumber: "INV-1",
    });
    const ev = await events(item.id);
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ type: "PURCHASED", locationId: storeroom, toStatus: "IN_STORAGE" });
    expect(ev[0].occurredAt.toISOString()).toBe(d("2026-01-10").toISOString());
  });
});

describe("assignItem", () => {
  it("reassigning closes the old assignment and opens a new one; UNASSIGNED carries no status change", async () => {
    const item = await newItem();
    const ana = await person("Ana");
    const ben = await person("Ben");

    await assignItem(item.id, { personId: ana.id, jobTitle: "Designer", locationId: hq, occurredAt: d("2026-02-01") }, userId);
    const after = await assignItem(item.id, { personId: ben.id, jobTitle: "Dev", locationId: remote, occurredAt: d("2026-03-01") }, userId);

    expect(after).toMatchObject({ status: "IN_USE", locationId: remote });
    const [first, second] = await assignments(item.id);
    expect(first).toMatchObject({ personId: ana.id, jobTitle: "Designer", locationId: hq, endedAt: d("2026-03-01") });
    expect(second).toMatchObject({ personId: ben.id, jobTitle: "Dev", locationId: remote, endedAt: null });

    const ev = await events(item.id);
    expect(ev.map((e) => e.type)).toEqual(["PURCHASED", "ASSIGNED", "UNASSIGNED", "ASSIGNED"]);
    expect(ev[1]).toMatchObject({ assignmentId: first.id, fromStatus: "IN_STORAGE", toStatus: "IN_USE" });
    expect(ev[2]).toMatchObject({ personId: ana.id, assignmentId: first.id, locationId: hq, fromStatus: null, toStatus: null });
    expect(ev[3]).toMatchObject({ personId: ben.id, assignmentId: second.id, locationId: remote, fromStatus: null, toStatus: null });
  });

  it("updates the person's current job title", async () => {
    const item = await newItem();
    const ana = await person("Ana", { jobTitle: "Junior" });
    await assignItem(item.id, { personId: ana.id, jobTitle: "Senior", occurredAt: d("2026-02-01") }, userId);
    expect((await db.person.findUniqueOrThrow({ where: { id: ana.id } })).jobTitle).toBe("Senior");
  });

  it("re-assigning to the same person starts a new holding period with the new position", async () => {
    const item = await newItem();
    const ana = await person("Ana");
    await assignItem(item.id, { personId: ana.id, jobTitle: "Junior", occurredAt: d("2026-02-01") }, userId);
    await assignItem(item.id, { personId: ana.id, jobTitle: "Senior", occurredAt: d("2026-06-01") }, userId);

    const rows = await assignments(item.id);
    expect(rows.map((a) => [a.jobTitle, a.endedAt === null])).toEqual([
      ["Junior", false],
      ["Senior", true],
    ]);
    expect((await events(item.id)).map((e) => e.type)).toEqual(["PURCHASED", "ASSIGNED", "UNASSIGNED", "ASSIGNED"]);
  });

  it("rejects inactive people and retired items", async () => {
    const item = await newItem();
    const gone = await person("Gone", { active: false });
    await expect(assignItem(item.id, { personId: gone.id, occurredAt: d("2026-02-01") }, userId)).rejects.toThrow(DomainError);

    const ana = await person("Ana");
    await changeStatus(item.id, { toStatus: "RETIRED", occurredAt: d("2026-02-01") }, userId);
    await expect(assignItem(item.id, { personId: ana.id, occurredAt: d("2026-02-02") }, userId)).rejects.toThrow(
      "Retired items can't be assigned",
    );
  });

  it("rolls back everything when assignment fails", async () => {
    const item = await newItem();
    const ana = await person("Ana");
    await assignItem(item.id, { personId: ana.id, occurredAt: d("2026-02-01") }, userId);
    await expect(assignItem(item.id, { personId: "missing", occurredAt: d("2026-03-01") }, userId)).rejects.toThrow();
    expect(await events(item.id)).toHaveLength(2);
    expect((await assignments(item.id))[0].endedAt).toBeNull();
  });
});

describe("unassign / move / status / repair / note", () => {
  it("returning an item closes the assignment, sets the chosen status and location", async () => {
    const item = await newItem();
    const ana = await person("Ana");
    await assignItem(item.id, { personId: ana.id, locationId: hq, occurredAt: d("2026-02-01") }, userId);
    const after = await unassignItem(item.id, { toStatus: "IN_STORAGE", locationId: storeroom, occurredAt: d("2026-03-01") }, userId);

    expect(after).toMatchObject({ status: "IN_STORAGE", locationId: storeroom });
    expect((await assignments(item.id))[0].endedAt).toEqual(d("2026-03-01"));
    expect((await events(item.id)).at(-1)).toMatchObject({
      type: "UNASSIGNED",
      locationId: storeroom,
      fromStatus: "IN_USE",
      toStatus: "IN_STORAGE",
    });
    await expect(unassignItem(item.id, { toStatus: "IN_STORAGE", occurredAt: d("2026-03-02") }, userId)).rejects.toThrow(
      "isn't assigned",
    );
  });

  it("returning without a location keeps the item where it was", async () => {
    const item = await newItem();
    const ana = await person("Ana");
    await assignItem(item.id, { personId: ana.id, locationId: hq, occurredAt: d("2026-02-01") }, userId);
    const after = await unassignItem(item.id, { toStatus: "IN_STORAGE", occurredAt: d("2026-03-01") }, userId);
    expect(after.locationId).toBe(hq);
  });

  it("moves unassigned items and rejects moving assigned ones", async () => {
    const item = await newItem("LT-1", { locationId: storeroom });
    const moved = await moveItem(item.id, { locationId: hq, occurredAt: d("2026-02-01") }, userId);
    expect(moved.locationId).toBe(hq);
    expect((await events(item.id)).at(-1)).toMatchObject({ type: "MOVED", locationId: hq, fromStatus: null });
    await expect(moveItem(item.id, { locationId: hq, occurredAt: d("2026-02-02") }, userId)).rejects.toThrow("already");

    const ana = await person("Ana");
    await assignItem(item.id, { personId: ana.id, occurredAt: d("2026-03-01") }, userId);
    await expect(moveItem(item.id, { locationId: storeroom, occurredAt: d("2026-03-02") }, userId)).rejects.toThrow(DomainError);
  });

  it("can't set 'in use' without an assignee; retiring an assigned item returns it", async () => {
    const item = await newItem();
    await expect(changeStatus(item.id, { toStatus: "IN_USE", occurredAt: d("2026-02-01") }, userId)).rejects.toThrow(DomainError);

    const ana = await person("Ana");
    await assignItem(item.id, { personId: ana.id, occurredAt: d("2026-02-01") }, userId);
    const retired = await changeStatus(item.id, { toStatus: "RETIRED", occurredAt: d("2026-03-01") }, userId);
    expect(retired.status).toBe("RETIRED");
    expect((await assignments(item.id))[0].endedAt).not.toBeNull();
    expect((await events(item.id)).at(-1)?.type).toBe("UNASSIGNED");
  });

  it("repair of an in-repair assigned item puts it back in use, stores the cost and updates condition", async () => {
    const item = await newItem();
    const ana = await person("Ana");
    await assignItem(item.id, { personId: ana.id, occurredAt: d("2026-02-01") }, userId);
    await changeStatus(item.id, { toStatus: "IN_REPAIR", occurredAt: d("2026-03-01") }, userId);
    const after = await recordRepair(
      item.id,
      { notes: "New screen", cost: 14900, condition: "Good 8/10", occurredAt: d("2026-03-10") },
      userId,
    );
    expect(after).toMatchObject({ status: "IN_USE", condition: "Good 8/10" });
    const [open] = await assignments(item.id);
    expect(open.endedAt).toBeNull();
    expect((await events(item.id)).at(-1)).toMatchObject({
      type: "REPAIRED",
      costCents: 14900,
      assignmentId: open.id,
      fromStatus: "IN_REPAIR",
      toStatus: "IN_USE",
    });
  });

  it("repair without a status change records no status fields", async () => {
    const item = await newItem();
    await recordRepair(item.id, { notes: "Cleaned fan", occurredAt: d("2026-02-01") }, userId);
    expect((await events(item.id)).at(-1)).toMatchObject({ type: "REPAIRED", fromStatus: null, toStatus: null, costCents: null });
  });

  it("notes only replace the condition when asked", async () => {
    const item = await newItem();
    await addNote(item.id, { notes: "Small scratch", setCondition: false, occurredAt: d("2026-02-01") }, userId);
    expect((await db.item.findUniqueOrThrow({ where: { id: item.id } })).condition).toBe("New");
    await addNote(item.id, { notes: "Screen not working", setCondition: true, occurredAt: d("2026-02-02") }, userId);
    expect((await db.item.findUniqueOrThrow({ where: { id: item.id } })).condition).toBe("Screen not working");
  });
});

describe("deleteItem", () => {
  it("deletes an item that only has its purchase event", async () => {
    const item = await newItem();
    expect(await canDeleteItem(item.id)).toBe(true);
    await deleteItem(item.id);
    expect(await db.item.count()).toBe(0);
    expect(await db.itemEvent.count()).toBe(0);
  });

  it("refuses to delete an item with history", async () => {
    const item = await newItem();
    await addNote(item.id, { notes: "Scratch", setCondition: false, occurredAt: d("2026-02-01") }, userId);
    expect(await canDeleteItem(item.id)).toBe(false);
    await expect(deleteItem(item.id)).rejects.toThrow("Retire it instead");
    expect(await db.itemEvent.count({ where: { itemId: item.id } })).toBe(2);
  });

  it("history can't be removed by deleting the item row directly", async () => {
    const item = await newItem();
    await expect(db.item.delete({ where: { id: item.id } })).rejects.toThrow();
  });
});

describe("setPersonActive", () => {
  it("blocks deactivating someone who still holds items, allows it after return", async () => {
    const item = await newItem();
    const ana = await person("Ana");
    await assignItem(item.id, { personId: ana.id, occurredAt: d("2026-02-01") }, userId);
    await expect(setPersonActive(ana.id, false)).rejects.toThrow("still has 1 item");
    await unassignItem(item.id, { toStatus: "IN_STORAGE", occurredAt: d("2026-03-01") }, userId);
    await expect(setPersonActive(ana.id, false)).resolves.toMatchObject({ active: false });
  });
});

describe("deleteLocation", () => {
  it("blocks deleting a location in use and allows an unused one", async () => {
    await newItem("LT-1", { locationId: hq });
    await expect(deleteLocation(hq)).rejects.toThrow(DomainError);
    await deleteLocation(remote);
    expect(await db.location.findUnique({ where: { id: remote } })).toBeNull();
  });
});
