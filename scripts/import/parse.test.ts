import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ExcelJS from "exceljs";
import { afterAll, describe, expect, it } from "vitest";
import { extract, parseCsv, peopleFromTable, proposeHolder } from "./extract-core";
import { FAKE_SECRET, inventoryRows, lineSheets } from "./fixtures";
import { parseInventory } from "./parse-inventory";
import { parseLines } from "./parse-lines";
import { ITEM_COLUMNS, parseSpecs, readReview, SHEETS, writeReview } from "./review";
import { anydeskId, excelDate, extractSerial, isCredentialLike, nameMatches, screenSize, splitBrandModel } from "./text";
import { addTable, readTable, readWorkbook } from "./xlsx";

const tmp = mkdtempSync(join(tmpdir(), "techdex-import-test-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe("text helpers", () => {
  it("normalises and matches names", () => {
    expect(nameMatches("LUCIA EJEMPLO", "Lucía Andrea Ejemplo Torres")).toBe(true);
    expect(nameMatches("DR PEDRO PRUEBA", "Pedro José Prueba")).toBe(true);
    expect(nameMatches("PRUEBA PEDRO", "Pedro Prueba")).toBe(false);
    expect(nameMatches("PEDRO", "Pedro Prueba")).toBe(false);
  });

  it("splits brand and model", () => {
    expect(splitBrandModel("HP N21 EliteDesk 800 G2 DM")).toMatchObject({ brand: "HP", model: "N21 EliteDesk 800 G2 DM" });
    expect(splitBrandModel("LENOVO_MT_83A1_BU_idea_FM_V15 G4 IRU")).toMatchObject({ brand: "Lenovo", model: "V15 G4 IRU" });
    expect(splitBrandModel("LENOVO MT_82YU_BU_idea_FMV15 G4 AMN").model).toBe("V15 G4 AMN");
    expect(splitBrandModel("LENOVO_MT_82YU_BU").model).toBe("MT 82YU");
    expect(splitBrandModel("GIGABYTE")).toMatchObject({ brand: null, clone: true });
    expect(splitBrandModel("TRIPP-LIFE").brand).toBe("Tripp Lite");
  });

  it("extracts serials and parses fields", () => {
    expect(extractSerial("S/N: SN00000000A R01")).toBe("SN00000000A");
    expect(extractSerial("8B34/AJ1Y8LT#ABM-5CD0000K6Y")).toBe("5CD0000K6Y");
    expect(extractSerial("SN")).toBeNull();
    expect(anydeskId("1000000001")).toBe("1000000001");
    expect(anydeskId("srv3.example.com")).toBeNull();
    expect(screenSize('"14"')).toBe('14"');
    expect(screenSize("LG 17")).toBeNull();
    expect(excelDate("46681")?.toISOString().slice(0, 10)).toBe("2027-10-21");
    expect(excelDate("MENSUAL")).toBeNull();
  });

  it("recognises credentials", () => {
    for (const s of ["clave: x", "Clave:Fake100", "claveadmin: abc", "pass: 1", "ABCDE-12345-FGHIJ-67890-KLMNO", "https://u:p@host"]) {
      expect(isCredentialLike(s), s).toBe(true);
    }
    for (const s of ["ROUTER WIFI", "CORE I5", "admin office", "DVD"]) expect(isCredentialLike(s), s).toBe(false);
  });
});

describe("parseInventory", () => {
  const { items, services, stats } = parseInventory(inventoryRows(), "inv.xlsx");
  const item = (key: string) => items.find((i) => i.key === key)!;
  const all = JSON.stringify({ items, services });

  it("never outputs secrets, keys, IPs or ignored columns", () => {
    expect(all).not.toContain(FAKE_SECRET);
    expect(all).not.toMatch(/\d+\.\d+\.\d+\.\d+/);
    expect(all).not.toContain("office-key");
    expect(all).not.toContain("WIN-KEY");
    expect(stats.dropped).toBeGreaterThanOrEqual(3);
    expect(stats.addresses).toBeGreaterThanOrEqual(1);
  });

  it("splits a desktop into PC, attached monitor and attached UPS", () => {
    expect(item("INV-2")).toMatchObject({ category: "Escritorio", brand: "HP", holder: "PEDRO PRUEBA", area: "CONTABILIDAD", branch: "Guayaquil" });
    expect(parseSpecs(item("INV-2").specs)).toMatchObject({ AnyDesk: "123456789", CPU: "CORE I5", RAM: "8 GB", "Unidad óptica": "Dvd" });
    expect(item("INV-2-MN")).toMatchObject({ category: "Monitor", brand: "LG", attachTo: "INV-2" });
    expect(item("INV-2-UP")).toMatchObject({ category: "UPS / Regulador", brand: "Tripp Lite", attachTo: "INV-2" });
  });

  it("keeps a laptop's screen as a spec, splits two monitors, and retires a damaged UPS unattached", () => {
    expect(parseSpecs(item("INV-3").specs).Pantalla).toBe('15.5"');
    expect(items.filter((i) => i.key.startsWith("INV-3-"))).toHaveLength(0);
    expect(item("INV-4-MN1")).toMatchObject({ brand: "Dell", attachTo: "INV-4" });
    expect(item("INV-4-MN2")).toMatchObject({ brand: "Dell", attachTo: "INV-4" });
    expect(item("INV-4-UP")).toMatchObject({ retired: "sí", attachTo: "", condition: "Dañado" });
    expect(item("INV-4")).toMatchObject({ description: "Escritorio (clon, placa Gigabyte)", holder: "LIBRE" });
  });

  it("handles branch equipment: routers to IT, internet links as services, phones, Cuenca", () => {
    expect(item("INV-7")).toMatchObject({ category: "Redes", brand: "MikroTik", branch: "Quito", holder: "SISTEMAS" });
    expect(item("INV-9")).toMatchObject({ category: "Redes", description: "Router Wifi" });
    expect(services.find((s) => s.key === "INV-8")).toMatchObject({ type: "INTERNET", name: "Internet Tvcable Quito", vendor: "Tvcable" });
    expect(items.find((i) => i.key === "INV-8")).toBeUndefined();
    expect(item("INV-11")).toMatchObject({ category: "Impresora", branch: "Manta", holder: "Agencia Manta" });
    expect(item("INV-13")).toMatchObject({ category: "Teléfono", branch: "Machala", holder: "ANA PRUEBA" });
    expect(parseSpecs(item("INV-13").specs).Extensión).toBe("187");
    expect(item("INV-14")).toMatchObject({ category: "Portátil", branch: "Cuenca" });
  });

  it("handles printers, contracts, scanners, licences, retired and misc sections", () => {
    expect(item("INV-16")).toMatchObject({ brand: "Epson", serial: "XCRC000001", ownership: "Propio", holder: "GERENCIA" });
    expect(item("INV-17")).toMatchObject({ ownership: "Arrendado", contract: "Contrato impresoras 2024", branch: "Quito", serial: "" });
    expect(item("INV-18")).toMatchObject({ retired: "sí", condition: "Dañada", contract: "Contrato impresoras 2022" });
    expect(services.map((s) => s.name)).toEqual(expect.arrayContaining(["Contrato impresoras 2022", "Contrato impresoras 2024"]));

    expect(item("INV-21")).toMatchObject({ category: "Escáner", brand: "Canon", holder: "PEDRO PRUEBA", branch: "Guayaquil" });
    expect(parseSpecs(item("INV-21").specs)["Último mantenimiento"]).toBe("2026-08-01");

    const ssl = services.find((s) => s.key === "INV-23")!;
    expect(ssl).toMatchObject({ type: "SSL", vendor: "Acme Ssl", cost: "245.86", billingMonths: "48", renewsAt: "2027-10-21", paymentMethod: "TC-ONLINE" });
    expect(services.find((s) => s.key === "INV-24")).toMatchObject({ type: "DOMAIN", identifier: "example.ec" });
    expect(services.find((s) => s.key === "INV-25")).toMatchObject({ status: "Cancelado" });

    expect(item("INV-27")).toMatchObject({ retired: "sí", holder: "", notes: "Último usuario: EX EMPLEADO" });
    expect(parseSpecs(item("INV-27").specs)).toMatchObject({ Monitor: "LG-E1942" });
    expect(items.filter((i) => i.key.startsWith("INV-27-"))).toHaveLength(0);

    expect(item("INV-29")).toMatchObject({ category: "Impresora", brand: "Kyocera", retired: "sí" });
    expect(item("INV-31")).toMatchObject({ category: "Redes", description: "Switch HP", serial: "SN0000001A" });
    expect(items.filter((i) => i.key.startsWith("INV-32-"))).toHaveLength(3);
  });

  it("fails loudly when a section marker is missing", () => {
    const rows = inventoryRows();
    rows.delete(19);
    expect(() => parseInventory(rows)).toThrow(/scanners/);
  });
});

describe("parseLines", () => {
  const { services } = parseLines(lineSheets());
  it("reads PBX contracts, CNT lines under their contract and mobile lines with flags", () => {
    expect(services.find((s) => s.type === "PBX" && s.vendor === "Claro")).toMatchObject({ identifier: "000111", cost: "90.79", branch: "Quito" });
    const cnt = services.filter((s) => s.type === "LANDLINE");
    expect(cnt).toHaveLength(2);
    expect(cnt[1]).toMatchObject({ contract: "PBX CNT Guayaquil", cost: "281.91" });
    expect(services.find((s) => s.identifier === "0990000001")).toMatchObject({ status: "Por reponer", branch: "Cuenca", vendor: "Claro" });
    expect(services.find((s) => s.identifier === "0990000002")?.details).toBe("SIM: eSIM");
    expect(services.find((s) => s.identifier === "0990000003")).toMatchObject({ status: "Por dar de baja", vendor: "Movistar" });
  });
});

describe("files", () => {
  it("reads xlsx with merged cells only once", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("PLANES ");
    ws.getCell("A1").value = "CONECEL";
    ws.mergeCells("A1:D1");
    ws.getCell("A2").value = 990000001;
    ws.getCell("B2").value = new Date(Date.UTC(2027, 0, 15));
    const path = join(tmp, "merged.xlsx");
    await wb.xlsx.writeFile(path);
    const [sheet] = await readWorkbook(path);
    expect(sheet.name).toBe("PLANES");
    expect(sheet.rows.get(1)).toEqual({ A: "CONECEL" });
    expect(sheet.rows.get(2)).toEqual({ A: "990000001", B: "2027-01-15" });
  });

  it("reads people lists with Spanish headers and semicolons", () => {
    const people = peopleFromTable(parseCsv('﻿Nombre;Correo;Departamento;Cargo;Sucursal\r\n"Prueba, Pedro";PEDRO@x.com;Ventas;Vendedor;gye\n'));
    expect(people).toEqual([{ name: "Prueba, Pedro", email: "pedro@x.com", department: "Ventas", jobTitle: "Vendedor", branch: "Guayaquil" }]);
  });

  it("proposes holders and round-trips the review workbook", async () => {
    const people = [{ name: "Pedro José Prueba", email: "pedro@x.com", department: "Contabilidad", jobTitle: "", branch: "Guayaquil" }];
    expect(proposeHolder("PEDRO PRUEBA", people).match).toBe("persona:pedro@x.com");
    expect(proposeHolder("contabilidad", people).match).toBe("departamento:Contabilidad");
    expect(proposeHolder("LIBRE", people).match).toBe("bodega");

    const { review, report } = extract(inventoryRows(), lineSheets(), people, { inventory: "inv.xlsx", lines: "lines.xlsx" });
    expect(report).not.toContain(FAKE_SECRET);
    expect(report).toContain("AnyDesk 987654321");
    const path = join(tmp, "review.xlsx");
    await writeReview(path, review);
    const back = await readReview(path);
    expect(back.items).toEqual(review.items);
    expect(back.services).toEqual(review.services);
    expect(back.people).toEqual(people);
    expect(report).toContain("# Informe de revisión de la importación");
  });

  it("still reads a workbook with the earlier English sheet and column names", async () => {
    const wb = new ExcelJS.Workbook();
    const row = Object.fromEntries(ITEM_COLUMNS.map((c) => [c.key, ""])) as Record<string, string>;
    Object.assign(row, { key: "OLD-1", category: "Laptop", retired: "yes" });
    // Old headers: the English aliases.
    addTable(wb, "Items", ITEM_COLUMNS.map((c) => ({ ...c, header: c.aliases![0] })), [row]);
    const path = join(tmp, "old.xlsx");
    await wb.xlsx.writeFile(path);
    const [read] = readTable(await readWorkbook(path), SHEETS.items, ITEM_COLUMNS);
    expect(read).toMatchObject({ key: "OLD-1", category: "Laptop", retired: "yes" });
  });
});
