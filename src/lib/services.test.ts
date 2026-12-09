import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "../../test/reset-db";
import { db } from "./db";
import { createItem, DomainError } from "./inventory";
import {
  addServiceNote,
  canDeleteService,
  changeServiceCost,
  changeServiceHolder,
  changeServiceStatus,
  createService,
  deleteService,
  monthlyCents,
  renewalState,
  renewService,
  updateService,
} from "./services";
import { itemSchema, serviceSchema } from "./validation";

let userId: string;
const d = (iso: string) => new Date(`${iso}T12:00:00`);

const newService = (extra: Record<string, string> = {}) =>
  createService(serviceSchema.parse({ type: "MOBILE_LINE", name: "Base Contabilidad", identifier: "0999", cost: "11.50", billingMonths: "1", startedAt: "2026-01-01", ...extra }), userId);

const history = (serviceId: string) => db.serviceEvent.findMany({ where: { serviceId }, orderBy: [{ occurredAt: "asc" }, { createdAt: "asc" }] });

beforeEach(async () => {
  await resetDb();
  userId = (await db.user.create({ data: { email: "a@x.com", name: "A", passwordHash: "x", role: "ADMIN" } })).id;
});

describe("monthly cost and renewals", () => {
  it("computes the monthly equivalent", () => {
    expect(monthlyCents({ costCents: 1150, billingMonths: 1 })).toBe(1150);
    expect(monthlyCents({ costCents: 24586, billingMonths: 48 })).toBe(512);
    expect(monthlyCents({ costCents: 3500, billingMonths: null })).toBeNull();
    expect(monthlyCents({ costCents: null, billingMonths: 12 })).toBeNull();
  });
  it("flags renewals within 30 days or overdue", () => {
    const now = d("2026-12-01");
    expect(renewalState(d("2026-12-20"), now)).toBe("soon");
    expect(renewalState(d("2026-11-20"), now)).toBe("expired");
    expect(renewalState(d("2027-03-01"), now)).toBe("ok");
  });
});

describe("service lifecycle", () => {
  it("creates with a CREATED event recording holder and price", async () => {
    const dept = await db.department.create({ data: { name: "Contabilidad" } });
    const s = await newService({ departmentId: dept.id });
    expect(s).toMatchObject({ costCents: 1150, billingMonths: 1, departmentId: dept.id, status: "ACTIVE" });
    expect(await history(s.id)).toMatchObject([{ type: "CREATED", departmentId: dept.id, costCents: 1150 }]);
  });

  it("records holder, cost, renewal and note changes; old values stay in history", async () => {
    const s = await newService();
    const ana = await db.person.create({ data: { name: "Ana", email: "ana@x.com" } });
    await changeServiceHolder(s.id, { personId: ana.id, occurredAt: d("2026-02-01") }, userId);
    await expect(changeServiceHolder(s.id, { personId: ana.id, occurredAt: d("2026-02-02") }, userId)).rejects.toThrow("ya es el responsable");
    await changeServiceCost(s.id, { cost: 1380, billingMonths: 1, occurredAt: d("2026-03-01") }, userId);
    await renewService(s.id, { renewsAt: d("2027-03-01"), occurredAt: d("2026-03-01") }, userId);
    await expect(renewService(s.id, { renewsAt: d("2027-01-01"), occurredAt: d("2026-03-02") }, userId)).rejects.toThrow("posterior");
    await addServiceNote(s.id, { notes: "SIM replaced", occurredAt: d("2026-04-01") }, userId);

    const after = await db.service.findUniqueOrThrow({ where: { id: s.id } });
    expect(after).toMatchObject({ personId: ana.id, costCents: 1380, renewsAt: d("2027-03-01") });
    const h = await history(s.id);
    expect(h.map((e) => e.type)).toEqual(["CREATED", "HOLDER_CHANGED", "COST_CHANGED", "RENEWED", "NOTE"]);
    expect(h[0].costCents).toBe(1150);
  });

  it("cancelled is final and cascades from a contract to its lines", async () => {
    const pbx = await newService({ type: "PBX", name: "CNT PBX Guayaquil" });
    const line = await newService({ type: "LANDLINE", name: "PBX line", parentId: pbx.id });
    await changeServiceStatus(pbx.id, { toStatus: "CANCELLED", occurredAt: d("2026-05-01") }, userId);
    expect((await db.service.findUniqueOrThrow({ where: { id: line.id } })).status).toBe("CANCELLED");
    await expect(changeServiceStatus(pbx.id, { toStatus: "ACTIVE", occurredAt: d("2026-05-02") }, userId)).rejects.toThrow(DomainError);
    await expect(changeServiceCost(line.id, { cost: 100, billingMonths: 1, occurredAt: d("2026-05-02") }, userId)).rejects.toThrow("cancelado");
  });

  it("keeps contracts one level deep", async () => {
    const pbx = await newService({ type: "PBX", name: "PBX" });
    const line = await newService({ type: "LANDLINE", name: "Line", parentId: pbx.id });
    await expect(newService({ name: "Nested", parentId: line.id })).rejects.toThrow("ya forma parte de un contrato");
    await expect(
      updateService(pbx.id, { type: "PBX", name: "PBX", parentId: pbx.id, details: undefined } as never),
    ).rejects.toThrow(DomainError);
  });

  it("deletes only services without history, lines or items", async () => {
    const fresh = await newService();
    expect(await canDeleteService(fresh.id)).toBe(true);
    await deleteService(fresh.id);

    const used = await newService();
    await addServiceNote(used.id, { notes: "x", occurredAt: d("2026-01-02") }, userId);
    await expect(deleteService(used.id)).rejects.toThrow("Cancélelo en su lugar");

    const lease = await newService({ type: "PRINTER_LEASE", name: "Contrato impresoras 2024" });
    const cat = await db.category.create({ data: { name: "Printer", prefix: "PR" } });
    await createItem(itemSchema.parse({ categoryId: cat.id, description: "Kyocera", ownership: "LEASED", contractId: lease.id }), userId);
    await expect(deleteService(lease.id)).rejects.toThrow("aún tiene");
  });

  it("drops the contract on owned items", async () => {
    const lease = await newService({ type: "PRINTER_LEASE", name: "Lease" });
    const cat = await db.category.create({ data: { name: "Printer", prefix: "PR" } });
    const item = await createItem(itemSchema.parse({ categoryId: cat.id, description: "Kyocera", contractId: lease.id }), userId);
    expect(item.contractId).toBeNull();
  });
});
