import { db } from "./db";

/** Choices for the service form and dialogs. `excludeId` leaves a service out of its own contract list. */
export async function serviceFormOptions(excludeId?: string) {
  const [vendors, contracts, branches, people, departments] = await Promise.all([
    db.vendor.findMany({ orderBy: { name: "asc" } }),
    // Only top-level services can be contracts (one level deep).
    db.service.findMany({
      where: { parentId: null, status: { not: "CANCELLED" }, ...(excludeId ? { id: { not: excludeId } } : {}) },
      orderBy: { name: "asc" },
      select: { id: true, name: true, identifier: true },
    }),
    db.branch.findMany({ orderBy: { name: "asc" } }),
    db.person.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    db.department.findMany({ orderBy: { name: "asc" } }),
  ]);
  const opt = (rows: { id: string; name: string }[]) => rows.map(({ id, name }) => ({ id, name }));
  return {
    vendors: opt(vendors),
    contracts: contracts.map((c) => ({ id: c.id, name: c.identifier ? `${c.name} · ${c.identifier}` : c.name })),
    branches: opt(branches),
    people: opt(people),
    departments: opt(departments),
  };
}
