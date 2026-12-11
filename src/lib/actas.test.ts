import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "../../test/reset-db";
import { renderActaPdf } from "./acta-pdf";
import {
  actaFileName,
  attachSigned,
  createOrUpdateDelivery,
  createOrUpdateReturn,
  dayPhrase,
  deliveryDefaults,
  removeSigned,
  returnDefaults,
  setLetterhead,
  spanishDayWords,
  type DeliverySnapshot,
  type ReturnSnapshot,
} from "./actas";
import { db } from "./db";
import { assignItem, attachItem, createItem, detachItem, DomainError, unassignItem } from "./inventory";
import { imageSize, letterheadMode, readStoredFile, saveFile, sniffType, storageRoot, tryReadStoredFile } from "./storage";
import {
  COMPANY_PLACEHOLDER,
  companySchema,
  deliveryActaSchema,
  itemSchema,
  personSchema,
  returnActaSchema,
  type DeliveryActaInput,
} from "./validation";

let userId: string;
let categoryId: string;
let monitorCategoryId: string;
let hq: string;
let storage: string;

const d = (iso: string) => new Date(`${iso}T12:00:00`);
const PDF = new TextEncoder().encode("%PDF-1.7\n%fake\n");
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

async function newItem(tag: string, extra: Record<string, string> = {}) {
  return createItem(itemSchema.parse({ assetTag: tag, categoryId, description: "Equipo", brand: "HP", model: "250 G10", ...extra }), userId);
}

const person = (name: string, extra: { nationalId?: string; jobTitle?: string } = {}) =>
  db.person.create({ data: { name, email: `${name.toLowerCase().replace(/\s/g, "")}@x.com`, ...extra } });

async function assignTo(itemId: string, personId: string, date = "2026-03-01") {
  await assignItem(itemId, { personId, locationId: hq, occurredAt: d(date), jobTitle: "Analista" }, userId);
  return (await db.assignment.findFirstOrThrow({ where: { itemId, endedAt: null } })).id;
}

/** Parses form-like input, as the server action does. */
function delivery(rows: { itemId: string }[], extra: Record<string, string> = {}): DeliveryActaInput {
  return deliveryActaSchema.parse({
    issuedAt: "2026-03-01",
    workMode: "HIBRIDA",
    cargador: "on",
    observations: "",
    rows: JSON.stringify(rows.map((r) => ({ itemId: r.itemId, condition: "NUEVO", accessories: "Cargador" }))),
    ...extra,
  });
}

beforeAll(async () => {
  storage = await mkdtemp(path.join(tmpdir(), "techdex-storage-"));
  process.env.STORAGE_DIR = storage;
});

afterAll(async () => {
  await rm(storage, { recursive: true, force: true });
});

beforeEach(async () => {
  await resetDb();
  userId = (await db.user.create({ data: { email: "a@x.com", name: "Allan Admin", passwordHash: "x", role: "ADMIN", jobTitle: "Soporte Técnico" } })).id;
  categoryId = (await db.category.create({ data: { name: "Portátil", prefix: "LT" } })).id;
  monitorCategoryId = (await db.category.create({ data: { name: "Monitor", prefix: "MN" } })).id;
  const branchId = (await db.branch.create({ data: { name: "Guayaquil" } })).id;
  hq = (await db.location.create({ data: { name: "Matriz", branchId } })).id;
  await db.companySettings.create({ data: { id: 1, legalName: "MED-EC S.A.", ruc: "0990000000001", itContact: "Soporte" } });
});

describe("Spanish wording helpers", () => {
  it("writes days in words, shortened before «días»", () => {
    expect(spanishDayWords(1)).toBe("un");
    expect(spanishDayWords(16)).toBe("dieciséis");
    expect(spanishDayWords(21)).toBe("veintiún");
    expect(spanishDayWords(25)).toBe("veinticinco");
    expect(spanishDayWords(31)).toBe("treinta y un");
    expect(() => spanishDayWords(32)).toThrow();
    expect(dayPhrase(1)).toBe("al primer día");
    expect(dayPhrase(25)).toBe("a los veinticinco días");
  });

  it("builds ASCII-only file names", () => {
    expect(actaFileName({ type: "DELIVERY", number: "EQ-2026-0001", personName: "María José Núñez" }, ".pdf")).toBe(
      "Acta-entrega-EQ-2026-0001-Maria-Jose-Nunez.pdf",
    );
    expect(actaFileName({ type: "RETURN", number: "DV-2026-0002", personName: "  " })).toBe("Acta-devolucion-DV-2026-0002-colaborador");
  });
});

describe("delivery acta", () => {
  it("lists the main item and the linked items the person now holds, and snapshots everything printed", async () => {
    const laptop = await newItem("LT-1", { serialNumber: "SN1", purchasedAt: "2026-02-20" });
    const monitor = await createItem(itemSchema.parse({ assetTag: "MN-1", categoryId: monitorCategoryId, description: "Monitor" }), userId);
    await attachItem(monitor.id, { parentId: laptop.id, occurredAt: d("2026-02-25") }, userId);
    const ana = await person("Ana Pérez", { nationalId: "0912345678", jobTitle: "Analista" });
    const assignmentId = await assignTo(laptop.id, ana.id);

    const defaults = await deliveryDefaults(assignmentId);
    expect(defaults.items.map((i) => i.assetTag)).toEqual(["LT-1", "MN-1"]);
    expect(defaults.previous).toBeNull();

    const acta = await createOrUpdateDelivery(assignmentId, delivery([{ itemId: laptop.id }, { itemId: monitor.id }]), userId);
    expect(acta.number).toBe("EQ-2026-0001");
    const snap = acta.data as unknown as DeliverySnapshot;
    expect(snap).toMatchObject({
      type: "DELIVERY",
      place: "Guayaquil",
      company: { legalName: "MED-EC S.A.", ruc: "0990000000001" },
      person: { name: "Ana Pérez", nationalId: "0912345678", jobTitle: "Analista" },
      signer: { name: "Allan Admin", jobTitle: "Soporte Técnico" },
      workMode: "HIBRIDA",
      accessories: { cargador: true, maletin: false, mouse: false, soporte: false },
    });
    expect(snap.rows.map((r) => [r.assetTag, r.category, r.serialNumber, r.condition])).toEqual([
      ["LT-1", "Portátil", "SN1", "NUEVO"],
      ["MN-1", "Monitor", undefined, "NUEVO"],
    ]);
    const items = await db.actaItem.findMany({ where: { actaId: acta.id }, orderBy: { position: "asc" } });
    expect(items.map((i) => i.itemId)).toEqual([laptop.id, monitor.id]);
    // The linked monitor finds the acta too, and the main item's timeline records it.
    expect(await db.acta.count({ where: { items: { some: { itemId: monitor.id } } } })).toBe(1);
    expect(await db.itemEvent.findFirst({ where: { itemId: laptop.id, type: "NOTE" } })).toMatchObject({
      notes: "Acta de entrega EQ-2026-0001 generada",
    });
  });

  it("numbers per type and year", async () => {
    const ana = await person("Ana");
    const ids: string[] = [];
    for (const [tag, date] of [["LT-1", "2026-03-01"], ["LT-2", "2026-04-01"], ["LT-3", "2027-01-05"]]) {
      const item = await newItem(tag);
      const a = await assignTo(item.id, ana.id, date);
      ids.push((await createOrUpdateDelivery(a, delivery([{ itemId: item.id }], { issuedAt: date }), userId)).number);
    }
    expect(ids).toEqual(["EQ-2026-0001", "EQ-2026-0002", "EQ-2027-0001"]);
  });

  it("regenerates with the same number until a signed copy is uploaded", async () => {
    const item = await newItem("LT-1");
    const ana = await person("Ana");
    const a = await assignTo(item.id, ana.id);
    const first = await createOrUpdateDelivery(a, delivery([{ itemId: item.id }]), userId);
    await db.person.update({ where: { id: ana.id }, data: { nationalId: "0911111111" } });
    const again = await createOrUpdateDelivery(a, delivery([{ itemId: item.id }], { observations: "Rayón" }), userId);
    expect(again.id).toBe(first.id);
    expect(again.number).toBe("EQ-2026-0001");
    expect(again.data as unknown as DeliverySnapshot).toMatchObject({ observations: "Rayón", person: { nationalId: "0911111111" } });
    expect(await db.acta.count()).toBe(1);

    await attachSigned(first.id, { bytes: PDF, name: "firmada.pdf" }, userId);
    await expect(createOrUpdateDelivery(a, delivery([{ itemId: item.id }]), userId)).rejects.toThrow("copia firmada");
  });

  it("refuses department holders, linked items, ended assignments, foreign rows and an unconfigured company", async () => {
    const laptop = await newItem("LT-1");
    const monitor = await newItem("LT-2");
    const other = await newItem("LT-3");
    await attachItem(monitor.id, { parentId: laptop.id, occurredAt: d("2026-02-25") }, userId);
    const dept = await db.department.create({ data: { name: "Ventas" } });
    await assignItem(other.id, { departmentId: dept.id, occurredAt: d("2026-03-01") }, userId);
    const deptAssignment = await db.assignment.findFirstOrThrow({ where: { itemId: other.id } });
    await expect(createOrUpdateDelivery(deptAssignment.id, delivery([{ itemId: other.id }]), userId)).rejects.toThrow("persona");

    const ana = await person("Ana");
    const a = await assignTo(laptop.id, ana.id);
    const monitorAssignment = await db.assignment.findFirstOrThrow({ where: { itemId: monitor.id, endedAt: null } });
    await expect(createOrUpdateDelivery(monitorAssignment.id, delivery([{ itemId: monitor.id }]), userId)).rejects.toThrow("LT-1");
    await expect(createOrUpdateDelivery(a, delivery([{ itemId: laptop.id }, { itemId: other.id }]), userId)).rejects.toThrow(DomainError);
    await expect(createOrUpdateDelivery(a, delivery([{ itemId: monitor.id }]), userId)).rejects.toThrow("principal");

    await db.companySettings.update({ where: { id: 1 }, data: { legalName: COMPANY_PLACEHOLDER } });
    await expect(createOrUpdateDelivery(a, delivery([{ itemId: laptop.id }]), userId)).rejects.toThrow("Empresa");
    await db.companySettings.update({ where: { id: 1 }, data: { legalName: "MED-EC S.A." } });

    await unassignItem(laptop.id, { toStatus: "IN_STORAGE", occurredAt: d("2026-05-01") }, userId);
    await expect(createOrUpdateDelivery(a, delivery([{ itemId: laptop.id }]), userId)).rejects.toThrow("devolución");
  });

  it("follows links made after the hand-over, and drops detached items", async () => {
    const laptop = await newItem("LT-1");
    const monitor = await newItem("LT-2");
    const ups = await newItem("LT-3");
    const ana = await person("Ana");
    const a = await assignTo(laptop.id, ana.id);
    await attachItem(monitor.id, { parentId: laptop.id, occurredAt: d("2026-03-05") }, userId);
    await attachItem(ups.id, { parentId: laptop.id, occurredAt: d("2026-03-05") }, userId);
    expect((await deliveryDefaults(a)).items.map((i) => i.assetTag)).toEqual(["LT-1", "LT-2", "LT-3"]);
    await detachItem(ups.id, { occurredAt: d("2026-03-06") }, userId);
    expect((await deliveryDefaults(a)).items.map((i) => i.assetTag)).toEqual(["LT-1", "LT-2"]);
  });
});

describe("return acta", () => {
  it("is only generated after the return, and starts from the delivery acta's rows", async () => {
    const laptop = await newItem("LT-1");
    const monitor = await newItem("LT-2");
    await attachItem(monitor.id, { parentId: laptop.id, occurredAt: d("2026-02-25") }, userId);
    const ana = await person("Ana");
    const a = await assignTo(laptop.id, ana.id);
    const entrega = await createOrUpdateDelivery(a, delivery([{ itemId: laptop.id }, { itemId: monitor.id }]), userId);

    const rows = JSON.stringify([
      { itemId: laptop.id, returned: true, condition: "BUENO", notes: "Sin novedad" },
      { itemId: monitor.id, returned: false, notes: "Robado" },
    ]);
    await expect(createOrUpdateReturn(a, returnActaSchema.parse({ issuedAt: "2026-06-01", rows }), userId)).rejects.toThrow("Devolver");

    await unassignItem(laptop.id, { toStatus: "IN_STORAGE", occurredAt: d("2026-06-01") }, userId);
    const defaults = await returnDefaults(a);
    expect(defaults.deliveryNumber).toBe(entrega.number);
    expect(defaults.items.map((i) => [i.assetTag, i.deliveredCondition, i.accessories])).toEqual([
      ["LT-1", "NUEVO", "Cargador"],
      ["LT-2", "NUEVO", "Cargador"],
    ]);

    const devolucion = await createOrUpdateReturn(a, returnActaSchema.parse({ issuedAt: "2026-06-01", rows }), userId);
    expect(devolucion.number).toBe("DV-2026-0001");
    const snap = devolucion.data as unknown as ReturnSnapshot;
    expect(snap.delivery).toEqual({ number: "EQ-2026-0001", issuedAt: entrega.issuedAt.toISOString() });
    expect(snap.rows.map((r) => [r.assetTag, r.returned, r.condition, r.notes])).toEqual([
      ["LT-1", true, "BUENO", "Sin novedad"],
      ["LT-2", false, undefined, "Robado"],
    ]);
  });

  it("works without a delivery acta for hand-overs from before actas existed", async () => {
    const item = await newItem("LT-1");
    const ana = await person("Ana");
    const a = await assignTo(item.id, ana.id);
    await unassignItem(item.id, { toStatus: "IN_STORAGE", occurredAt: d("2026-06-01") }, userId);
    const rows = JSON.stringify([{ itemId: item.id, returned: true, condition: "REGULAR" }]);
    const acta = await createOrUpdateReturn(a, returnActaSchema.parse({ issuedAt: "2026-06-01", rows }), userId);
    expect((acta.data as unknown as ReturnSnapshot).delivery).toBeUndefined();
  });
});

describe("signed copies", () => {
  async function newActa() {
    const item = await newItem("LT-1");
    const ana = await person("Ana");
    const a = await assignTo(item.id, ana.id);
    return createOrUpdateDelivery(a, delivery([{ itemId: item.id }]), userId);
  }

  it("stores PDF, JPEG or PNG, replaces the earlier file, and can be removed", async () => {
    const acta = await newActa();
    await attachSigned(acta.id, { bytes: PDF, name: "escaneo.pdf" }, userId);
    const first = await db.acta.findUniqueOrThrow({ where: { id: acta.id } });
    expect(first).toMatchObject({ signedName: "escaneo.pdf", signedMime: "application/pdf", signedSize: PDF.length, signedById: userId });
    expect(Buffer.from(await readStoredFile(first.signedPath!)).subarray(0, 5).toString()).toBe("%PDF-");

    await attachSigned(acta.id, { bytes: PNG, name: "foto.png" }, userId);
    const second = await db.acta.findUniqueOrThrow({ where: { id: acta.id } });
    expect(second.signedMime).toBe("image/png");
    expect(await tryReadStoredFile(first.signedPath)).toBeNull();

    await removeSigned(acta.id, userId);
    const cleared = await db.acta.findUniqueOrThrow({ where: { id: acta.id } });
    expect(cleared.signedPath).toBeNull();
    expect(await tryReadStoredFile(second.signedPath)).toBeNull();
    const notes = (await db.itemEvent.findMany({ where: { type: "NOTE" }, orderBy: { createdAt: "asc" } })).map((e) => e.notes);
    expect(notes).toEqual([
      "Acta de entrega EQ-2026-0001 generada",
      "Copia firmada del acta EQ-2026-0001 subida",
      "Copia firmada del acta EQ-2026-0001 reemplazada",
      "Copia firmada del acta EQ-2026-0001 eliminada",
    ]);
  });

  it("checks the content, not the name, and the size", async () => {
    const acta = await newActa();
    const files = async () => (await readdir(storage, { recursive: true })).filter((f) => f.includes("."));
    const before = await files();
    const exe = new Uint8Array([0x4d, 0x5a, 0x90, 0x00]);
    await expect(attachSigned(acta.id, { bytes: exe, name: "acta.pdf" }, userId)).rejects.toThrow("Formato no admitido");
    await expect(attachSigned(acta.id, { bytes: new Uint8Array(), name: "x.pdf" }, userId)).rejects.toThrow("vacío");
    const big = new Uint8Array(10 * 1024 * 1024 + 1);
    big.set(PDF);
    await expect(attachSigned(acta.id, { bytes: big, name: "x.pdf" }, userId)).rejects.toThrow("10 MB");
    // Nothing was written for the refused uploads.
    expect(await files()).toEqual(before);
  });
});

describe("storage", () => {
  it("identifies files by their first bytes", () => {
    expect(sniffType(PDF)?.ext).toBe("pdf");
    expect(sniffType(PNG)?.ext).toBe("png");
    expect(sniffType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))?.ext).toBe("jpg");
    expect(sniffType(new TextEncoder().encode("hola"))).toBeNull();
  });

  it("never reads or writes outside the storage folder", async () => {
    expect(storageRoot()).toBe(path.resolve(storage));
    await expect(readStoredFile("../outside.txt")).rejects.toThrow("fuera");
    await expect(readStoredFile(path.resolve(storage, "..", "x"))).rejects.toThrow("fuera");
    await expect(saveFile("../escape", "pdf", PDF)).rejects.toThrow("fuera");
  });
});

describe("PDF", () => {
  it("renders delivery and return actas, with and without a letterhead", async () => {
    const laptop = await newItem("LT-1");
    const ana = await person("Ana Pérez");
    const a = await assignTo(laptop.id, ana.id);
    const entrega = await createOrUpdateDelivery(a, delivery([{ itemId: laptop.id }]), userId);
    await unassignItem(laptop.id, { toStatus: "IN_STORAGE", occurredAt: d("2026-06-01") }, userId);
    const rows = JSON.stringify([{ itemId: laptop.id, returned: true, condition: "BUENO" }]);
    const devolucion = await createOrUpdateReturn(a, returnActaSchema.parse({ issuedAt: "2026-06-01", rows }), userId);

    for (const acta of [entrega, devolucion]) {
      const pdf = await renderActaPdf(acta.data as never, null);
      expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    }
    // A 1x1 PNG letterhead.
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    );
    await setLetterhead(png);
    const company = await db.companySettings.findUniqueOrThrow({ where: { id: 1 } });
    const withLetterhead = await renderActaPdf(entrega.data as never, await readStoredFile(company.letterheadPath!));
    expect(withLetterhead.subarray(0, 5).toString()).toBe("%PDF-");
  });
});

describe("schemas", () => {
  it("accepts an empty cédula and upper-cases passports", () => {
    expect(personSchema.parse({ name: "A", email: "a@x.com", nationalId: "" }).nationalId).toBeUndefined();
    expect(personSchema.parse({ name: "A", email: "a@x.com", nationalId: " ab123 " }).nationalId).toBe("AB123");
  });

  it("requires a real legal name and a 13-digit RUC", () => {
    expect(companySchema.safeParse({ legalName: COMPANY_PLACEHOLDER }).success).toBe(false);
    expect(companySchema.safeParse({ legalName: "MED-EC S.A.", ruc: "123" }).success).toBe(false);
    expect(companySchema.parse({ legalName: "MED-EC S.A.", ruc: "0990000000001" })).toMatchObject({ ruc: "0990000000001" });
    expect(companySchema.parse({ legalName: "MED-EC S.A.", ruc: "" }).ruc).toBeUndefined();
  });

  it("parses acta rows from JSON and caps them", () => {
    expect(deliveryActaSchema.safeParse({ issuedAt: "2026-03-01", rows: "nope" }).success).toBe(false);
    expect(deliveryActaSchema.safeParse({ issuedAt: "2026-03-01", rows: "[]" }).success).toBe(false);
    const many = JSON.stringify(Array.from({ length: 21 }, (_, i) => ({ itemId: `i${i}`, condition: "BUENO" })));
    expect(deliveryActaSchema.safeParse({ issuedAt: "2026-03-01", rows: many }).success).toBe(false);
    expect(deliveryActaSchema.parse({ issuedAt: "2026-03-01", workMode: "", rows: '[{"itemId":"x","condition":"NUEVO"}]' }).workMode).toBeUndefined();
  });
});

describe("letterhead layout", () => {
  const png = (w: number, h: number) => {
    const b = new Uint8Array(24);
    b.set(PNG.subarray(0, 8));
    new DataView(b.buffer).setUint32(16, w);
    new DataView(b.buffer).setUint32(20, h);
    return b;
  };
  // Minimal JPEG: SOI, an APP0 segment, then a SOF0 frame header with height 2105 and width 1488.
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x08, 0x39, 0x05, 0xd0, 0x03]);

  it("reads image sizes from PNG and JPEG headers", () => {
    expect(imageSize(png(762, 291))).toEqual({ width: 762, height: 291 });
    expect(imageSize(jpeg)).toEqual({ width: 1488, height: 2105 });
    expect(imageSize(PDF)).toBeNull();
  });

  it("prints A4 portrait images as a full page and anything else as a header logo", () => {
    expect(letterheadMode({ width: 1488, height: 2105 })).toBe("page");
    expect(letterheadMode({ width: 762, height: 291 })).toBe("logo");
    expect(letterheadMode({ width: 2105, height: 1488 })).toBe("logo");
    expect(letterheadMode(null)).toBe("logo");
  });

  it("renders with a logo", async () => {
    const pdf = await renderActaPdf(
      {
        version: 1, type: "RETURN", number: "DV-2026-0001", issuedAt: new Date().toISOString(),
        company: { legalName: "MED-EC S.A." }, person: { name: "Ana" }, signer: { name: "Allan" }, rows: [],
      },
      Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
        "base64",
      ),
    );
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  });
});
