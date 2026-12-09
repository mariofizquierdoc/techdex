import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "../../src/lib/db";
import { resetDb } from "../../test/reset-db";
import { extract } from "./extract-core";
import { FAKE_SECRET, inventoryRows, lineSheets } from "./fixtures";
import { importCategory, loadReview, LoadError, parseMatch } from "./loader";
import { writeReview, type Review } from "./review";

const tmp = mkdtempSync(join(tmpdir(), "techdex-load-test-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const PEOPLE = [
  { name: "Pedro José Prueba", email: "pedro@x.com", department: "Contabilidad", jobTitle: "Contador", branch: "Guayaquil" },
  { name: "Lucía Ejemplo", email: "lucia@x.com", department: "Ventas", jobTitle: "Vendedora", branch: "Guayaquil" },
  { name: "Ana Prueba", email: "ana@x.com", department: "Ventas", jobTitle: "", branch: "Machala" },
  { name: "Carla Cuenca", email: "carla@x.com", department: "Gerencia", jobTitle: "Gerente", branch: "Cuenca" },
];

/** The fixture review with every holder decided, as the person would leave it. */
function reviewed(): Review {
  const { review } = extract(inventoryRows(), lineSheets(), PEOPLE, { inventory: "inv.xlsx", lines: "lines.xlsx" });
  for (const h of review.holders) {
    if (!h.match) h.match = /AGENCIA/i.test(h.holder) ? "departamento:Sistemas" : "bodega";
  }
  return review;
}

beforeEach(async () => {
  await resetDb();
  await db.user.create({ data: { email: "admin@x.com", name: "Admin", passwordHash: "x", role: "ADMIN" } });
});

describe("loadReview", () => {
  it("imports people, items, attachments and services through the domain rules", async () => {
    const s = await loadReview(reviewed(), { importedAt: new Date("2026-12-01T12:00:00") });
    expect(s.people.created).toBe(4);
    expect(s.attached).toBeGreaterThan(0);
    expect(s.itemsByStatus.RETIRED).toBeGreaterThan(0);

    // The desktop went to Pedro with its monitor and UPS following it.
    const pedro = await db.person.findUniqueOrThrow({ where: { email: "pedro@x.com" }, include: { department: true, branch: true } });
    expect(pedro).toMatchObject({ jobTitle: "Contador", department: { name: "Contabilidad" }, branch: { name: "Guayaquil" } });
    const pc = await db.item.findFirstOrThrow({
      where: { category: { name: "Escritorio" }, assignments: { some: { personId: pedro.id, endedAt: null } } },
      include: { attached: true, events: { orderBy: { createdAt: "asc" } }, location: true },
    });
    expect(pc.assetTag).toMatch(/^DT-\d{4}$/);
    expect(pc.location?.name).toBe("Contabilidad");
    expect(pc.events.map((e) => e.type)).toEqual(["IMPORTED", "ASSIGNED", "ATTACHED", "ATTACHED"]);
    expect(pc.events[0].notes).toBe("Importado desde inv.xlsx fila 2");
    expect(pc.attached.map((a) => a.status)).toEqual(["IN_USE", "IN_USE"]);

    // Storage, retired, leased.
    const clone = await db.item.findFirstOrThrow({ where: { description: "Escritorio (clon, placa Gigabyte)" } });
    expect(clone.status).toBe("IN_STORAGE");
    const damagedUps = await db.item.findFirstOrThrow({ where: { condition: "Dañado" } });
    expect(damagedUps).toMatchObject({ status: "RETIRED", attachedToId: null });
    const leased = await db.item.findFirstOrThrow({ where: { ownership: "LEASED", status: { not: "RETIRED" } }, include: { contract: true } });
    expect(leased.contract?.name).toBe("Contrato impresoras 2024");

    // Services: CNT lines under their contract, flags as statuses, holders matched.
    const cnt = await db.service.findFirstOrThrow({ where: { name: "PBX CNT Guayaquil" }, include: { children: true, events: true } });
    expect(cnt.children).toHaveLength(2);
    expect(cnt.events.map((e) => e.type)).toEqual(["IMPORTED"]);
    expect(await db.service.findFirst({ where: { identifier: "0990000001" } })).toMatchObject({ status: "TO_REPLACE" });
    const carla = await db.person.findUniqueOrThrow({ where: { email: "carla@x.com" } });
    expect(await db.service.findFirst({ where: { identifier: "0990000001" } })).toMatchObject({ personId: carla.id });
    expect(await db.service.findFirst({ where: { name: { contains: "Firewall" } } })).toMatchObject({ status: "CANCELLED" });

    // Nothing secret reached the database.
    const dump = JSON.stringify([await db.item.findMany(), await db.service.findMany(), await db.itemEvent.findMany()]);
    expect(dump).not.toContain(FAKE_SECRET);
    expect(dump).not.toMatch(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/);
  });

  it("writes nothing when the review has problems, and lists them all", async () => {
    const review = reviewed();
    review.holders.find((h) => h.holder === "PEDRO PRUEBA")!.match = "";
    review.items[0].category = "Spaceship";
    review.holders[0].match = "person:nobody@x.com";
    const err = await loadReview(review).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LoadError);
    const problems = (err as LoadError).problems.join("\n");
    expect(problems).toContain('categoría desconocida "Spaceship"');
    expect(problems).toContain('responsable "PEDRO PRUEBA" no tiene correspondencia');
    expect(problems).toContain("nobody@x.com, que no está en la hoja Personas");
    expect(await db.item.count()).toBe(0);
    expect(await db.person.count()).toBe(0);
  });

  it("accepts the earlier English values and reuses categories by prefix", async () => {
    expect(parseMatch("person:A@x.com")).toEqual({ kind: "person", email: "a@x.com" });
    expect(parseMatch("department: Caja")).toEqual({ kind: "department", name: "Caja" });
    expect(parseMatch("storage")).toEqual({ kind: "storage" });
    expect(parseMatch("bodega")).toEqual({ kind: "storage" });
    expect(parseMatch("someone")).toBe("invalid");
    expect(importCategory("Laptop")).toEqual({ name: "Portátil", prefix: "LT" });
    expect(importCategory("portatil")).toEqual({ name: "Portátil", prefix: "LT" });
    expect(importCategory("Spaceship")).toBeNull();

    // A database seeded with the English names keeps them; English values still load.
    await db.category.create({ data: { name: "Desktop", prefix: "DT" } });
    const review = reviewed();
    for (const i of review.items) {
      if (i.ownership === "Propio") i.ownership = "Owned";
      if (i.retired) i.retired = "yes";
    }
    for (const s of review.services) if (s.status === "Activo") s.status = "Active";
    for (const h of review.holders) h.match = h.match.replace(/^persona:/, "person:").replace(/^departamento:/, "department:").replace(/^bodega$/, "storage");
    await loadReview(review);
    expect(await db.category.count({ where: { prefix: "DT" } })).toBe(1);
    expect(await db.item.count({ where: { category: { name: "Desktop" } } })).toBeGreaterThan(0);
    expect(await db.item.count({ where: { status: "RETIRED" } })).toBeGreaterThan(0);
  });

  it("refuses a database that already has items, unless allowed", async () => {
    await loadReview(reviewed());
    await expect(loadReview(reviewed())).rejects.toThrow(LoadError);
  });

  it("skips rows and merges duplicates into the row kept", async () => {
    const review = reviewed();
    const dup = review.items.find((i) => i.key === "INV-5")!;
    dup.mergeInto = "INV-3";
    review.items.find((i) => i.key === "INV-31")!.skip = "sí";
    const s = await loadReview(review);
    expect(s).toMatchObject({ merged: 1, skipped: 1 });
    const kept = await db.itemEvent.findFirstOrThrow({ where: { type: "IMPORTED", notes: { contains: "inv.xlsx fila 3" } } });
    expect(kept.notes).toContain("También figura en inv.xlsx fila 5");
    expect(await db.item.count({ where: { serialNumber: "SN0000001A" } })).toBe(0);
  });
});

describe("import:load --dry-run", () => {
  it("validates and loads into a copy, leaving the database untouched", async () => {
    const file = join(tmp, "review.xlsx");
    await writeReview(file, reviewed());
    const out = execFileSync(process.execPath, ["--import", "tsx", "scripts/import/load.ts", "--dry-run", "--file", file], {
      env: { ...process.env, DATABASE_URL: "file:./test.db" },
      encoding: "utf8",
    });
    expect(out).toContain("SIMULACRO: no se guardó nada");
    expect(out).toMatch(/Equipos\s+\d+/);
    expect(await db.item.count()).toBe(0);
    expect(await db.person.count()).toBe(0);
  }, 60_000);
});
