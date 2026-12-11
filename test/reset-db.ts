import { db } from "@/lib/db";

/** Empties every table, children before parents, so each test file starts clean in any order. */
export async function resetDb() {
  await db.serviceEvent.deleteMany();
  await db.itemEvent.deleteMany();
  await db.actaItem.deleteMany();
  await db.acta.deleteMany();
  await db.counter.deleteMany();
  await db.companySettings.deleteMany();
  await db.assignment.deleteMany();
  await db.item.updateMany({ data: { attachedToId: null } });
  await db.item.deleteMany();
  await db.service.updateMany({ data: { parentId: null } });
  await db.service.deleteMany();
  await db.vendor.deleteMany();
  await db.person.deleteMany();
  await db.location.deleteMany();
  await db.department.deleteMany();
  await db.branch.deleteMany();
  await db.category.deleteMany();
  await db.user.deleteMany();
}
