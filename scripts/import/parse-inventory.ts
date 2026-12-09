import type { ItemRow, ServiceRow } from "./review";
import { specsString } from "./review";
import {
  anydeskId,
  bareSerial,
  branchIn,
  cents,
  clean,
  excelDate,
  extractSerial,
  hasAddress,
  isCredentialLike,
  isoDay,
  norm,
  screenSize,
  splitBrandModel,
  titleCase,
} from "./text";
import type { SheetRows } from "./xlsx";

/**
 * Parses INVENTARIO SISTEMAS.xlsx (one sheet in sections) into proposed items and services.
 *
 * Privacy rules:
 * - each section reads only its whitelisted columns; the IP, Office, email, antivirus and licence
 *   columns (E–J, L, M–P in the computer blocks) are never read;
 * - every cell that is read also goes through the credential guard: matching values are dropped
 *   and only counted.
 */

export type ParseStats = { dropped: number; addresses?: number; sections: Record<string, number>; warnings: string[] };
export type InventoryResult = { items: ItemRow[]; services: ServiceRow[]; stats: ParseStats };

type Section = "computers" | "printers" | "scanners" | "licences" | "retired" | "damaged" | "misc";

const ALLOWED: Record<Section, string> = {
  computers: "ABCDKQRSTUVWXY",
  retired: "ABCDKQRSTUVWXY",
  printers: "ABCDKQ",
  scanners: "ABCDK",
  // The licence block has its own headers: E is the vendor, L the price, M the payment method.
  licences: "ABCEKLMO",
  damaged: "ABC",
  misc: "ABCD",
};

const SECTION_LABEL: Record<Section, string> = {
  computers: "Computadoras y equipos de sucursal",
  printers: "Impresoras",
  scanners: "Escáneres",
  licences: "Licencias",
  retired: "Equipos dados de baja",
  damaged: "Impresoras dañadas",
  misc: "Equipos varios",
};

export const PRINTER_CONTRACT = (year: string) => `Contrato impresoras ${year}`;

/** Reads cells through the column whitelist and the credential guard. */
class Reader {
  constructor(
    private stats: ParseStats,
    private section: Section,
    private row: Record<string, string>,
  ) {}
  get(col: string): string {
    if (!ALLOWED[this.section].includes(col)) throw new Error(`Error del importador: la columna ${col} no está permitida en ${this.section}`);
    const v = clean(this.row[col]);
    if (!v) return "";
    if (isCredentialLike(v)) {
      this.stats.dropped++;
      return "";
    }
    if (hasAddress(v)) {
      this.stats.addresses = (this.stats.addresses ?? 0) + 1;
      return "";
    }
    return v;
  }
}

const blankItem = (key: string, n: number, section: Section, file: string): ItemRow => ({
  key,
  source: `${file} fila ${n}`,
  section: SECTION_LABEL[section],
  category: "",
  description: "",
  brand: "",
  model: "",
  serial: "",
  specs: "",
  branch: "Guayaquil",
  area: "",
  holder: "",
  retired: "",
  condition: "",
  ownership: "Propio",
  contract: "",
  attachTo: "",
  mergeInto: "",
  skip: "",
  notes: "",
});

export const blankService = (key: string, source: string): ServiceRow => ({
  key,
  source,
  type: "",
  name: "",
  identifier: "",
  vendor: "",
  contract: "",
  branch: "",
  holder: "",
  cost: "",
  billingMonths: "",
  renewsAt: "",
  paymentMethod: "",
  status: "Activo",
  details: "",
  notes: "",
  skip: "",
});

const describe = (category: string, brand: string | null, model: string | null, fallback = "") =>
  clean([category, brand, model].filter(Boolean).join(" ")) || fallback || category;

const MONITOR = /^(LG|DELL|ACER|BENQ|SAMSUNG|AOC|HP|VIEWSONIC|W\d{4})/;
const NOTHING = /^(NO|0|N\/A|NINGUNO|-)$/;

/** Branch infrastructure has no personal holder; IT looks after it. */
const INFRA_HOLDER = "SISTEMAS";

export function parseInventory(rows: SheetRows, file = "INVENTARIO SISTEMAS.xlsx"): InventoryResult {
  const stats: ParseStats = { dropped: 0, sections: {}, warnings: [] };
  const items: ItemRow[] = [];
  const services: ServiceRow[] = [];
  const contracts = new Set<string>();
  const seen = new Set<string>();

  let section: Section = "computers";
  let branch = "Guayaquil";
  let skipHeaderRows = 0;
  const count = (label: string) => (stats.sections[label] = (stats.sections[label] ?? 0) + 1);
  const markIfFound = (m: string) => seen.add(m);

  const ordered = [...rows.entries()].sort((a, b) => a[0] - b[0]);
  if (!ordered.length || !norm(ordered[0][1].B).startsWith("DEPART")) {
    throw new Error(`${file}: la fila 1 debería ser el encabezado (item, DEPART, …). ¿Es el archivo correcto?`);
  }

  for (const [n, raw] of ordered.slice(1)) {
    const A = norm(raw.A);
    const B = norm(raw.B);

    // ----- Section markers -----
    if (A.startsWith("EQUIPOS QUE SE DIERON DE BAJA")) {
      section = "retired";
      branch = "Guayaquil";
      markIfFound("retired");
      continue;
    }
    if (!A && ["QUITO", "MANTA", "MACHALA"].includes(B) && section === "computers") {
      branch = titleCase(B);
      markIfFound(B);
      continue;
    }
    if (B.startsWith("IMPRESORAS CONTRATO")) {
      section = "printers";
      branch = "Guayaquil";
      markIfFound("printers");
      continue;
    }
    if (B === "ESCANER") {
      section = "scanners";
      markIfFound("scanners");
      skipHeaderRows = 1;
      continue;
    }
    if (B === "LICENCIA") {
      section = "licences";
      markIfFound("licences");
      continue;
    }
    if (B.startsWith("IMPRESORAS DANADAS")) {
      section = "damaged";
      markIfFound("damaged");
      continue;
    }
    if (B === "EQUIPOS VARIOS") {
      section = "misc";
      markIfFound("misc");
      continue;
    }
    // Cuenca has no header row: its block starts at the first "… CUENCA" row after Machala.
    if (section === "computers" && seen.has("MACHALA") && B.includes("CUENCA") && raw.A) {
      branch = "Cuenca";
      markIfFound("CUENCA");
    }
    if (skipHeaderRows > 0) {
      skipHeaderRows--;
      if (B === "EQUIPO") continue;
    }

    const r = new Reader(stats, section, raw);
    const has = (...cols: string[]) => cols.some((c) => ALLOWED[section].includes(c) && clean(raw[c]));
    if (!has("B", "C", "D", "Q", "R")) continue; // a lone item number or an empty line

    const key = `INV-${n}`;
    const before = items.length + services.length;
    switch (section) {
      case "computers":
      case "retired":
        parseComputerBlockRow(r, n, key, section, branch, file, items, services, stats);
        break;
      case "printers":
        parsePrinterRow(r, n, key, file, items, contracts);
        break;
      case "scanners":
        parseScannerRow(r, n, key, file, items);
        break;
      case "licences":
        parseLicenceRow(r, n, key, file, services);
        break;
      case "damaged":
        parseDamagedPrinterRow(r, n, key, file, items);
        break;
      case "misc":
        parseMiscRow(r, n, key, file, items);
        break;
    }
    if (items.length + services.length > before) count(SECTION_LABEL[section]);
  }

  const missing = ["QUITO", "MANTA", "MACHALA", "CUENCA", "printers", "scanners", "licences", "retired", "damaged", "misc"].filter(
    (m) => !seen.has(m),
  );
  if (missing.length) {
    throw new Error(`${file}: no se encontraron las secciones esperadas: ${missing.join(", ")}. El formato cambió; revise la hoja antes de importar.`);
  }

  for (const year of [...contracts].sort()) {
    services.push({
      ...blankService(`PRINTER-LEASE-${year}`, `${file} (contrato de impresoras ${year})`),
      type: "PRINTER_LEASE",
      name: PRINTER_CONTRACT(year),
      branch: "Guayaquil",
      notes: "Creado desde la lista de impresoras; agregue el proveedor y el precio.",
    });
  }

  dedupeSerials(items, stats);
  return { items, services, stats };
}

// ---------- Computer blocks (Guayaquil, branches, retired) ----------

function parseComputerBlockRow(
  r: Reader,
  n: number,
  key: string,
  section: "computers" | "retired",
  branch: string,
  file: string,
  items: ItemRow[],
  services: ServiceRow[],
  stats: ParseStats,
) {
  const depart = r.get("B");
  const type = norm(r.get("C"));
  const user = r.get("D");
  const cpu = r.get("R");
  const retired = section === "retired";

  // Branch equipment rows carry their type in DEPART; anything else with a CPU is a computer.
  const B = norm(depart);
  const equipment = /^(IP PUBLICA|IMPRESORA|SUCURSALES|BIOMETRICO|DVR|GRABADOR|ROUTER|SWITCH|SWICH)/.test(B);
  if (type === "LAPTOP" || type === "DESKTOP" || (cpu && !equipment)) {
    // An area that is just a branch name ("CUENCA") means the computer is at that branch.
    const own = branchIn(depart);
    const at = own && norm(depart).replace(/^GERENCIA /, "") === norm(own) ? own : branch;
    items.push(...computerItems(r, n, key, section, at, file, { depart, type, user, cpu, retired }));
    return;
  }

  const item = { ...blankItem(key, n, section, file), branch, retired: retired ? "sí" : "" };
  const d = r.get("D");

  if (B.startsWith("IP PUBLICA")) {
    // An internet link. Only the provider is kept: addresses and DNS stay out.
    const vendor = titleCase(d || B.replace("IP PUBLICA", ""));
    services.push({
      ...blankService(key, `${file} fila ${n}`),
      type: "INTERNET",
      name: `Internet ${vendor} ${branch}`,
      vendor,
      branch,
      holder: INFRA_HOLDER,
    });
    return;
  }

  if (B.startsWith("IMPRESORA")) {
    const bm = splitBrandModel(B.replace(/^IMPRESORA\s*/, "") || d);
    const bm2 = bm.brand ? bm : splitBrandModel(d);
    const area = clean(r.get("C"));
    items.push({
      ...item,
      category: "Impresora",
      brand: bm2.brand ?? "",
      model: bm2.model ?? "",
      description: describe("Impresora", bm2.brand, bm2.model),
      area: /\d/.test(area) ? "" : area,
      holder: `Agencia ${branch}`,
      notes: bm2.brand && d && !splitBrandModel(d).brand ? titleCase(d) : "",
    });
    return;
  }

  if (B.startsWith("SUCURSALES")) {
    const ext = r.get("C");
    items.push({
      ...item,
      category: "Teléfono",
      description: "Teléfono IP",
      specs: specsString({ Extensión: /^\d{2,5}$/.test(ext) ? ext : "" }),
      holder: d,
      notes: "Revisar: figura en SUCURSALES; se importó como extensión de teléfono IP.",
    });
    return;
  }

  const kinds: [RegExp, string, string][] = [
    [/^BIOMETRICO/, "Biométrico", "Reloj biométrico"],
    [/^(DVR|GRABADOR)/, "CCTV / Seguridad", "Grabador de video"],
    [/^ROUTER/, "Redes", "Router"],
    [/^(SWITCH|SWICH)/, "Redes", "Switch"],
  ];
  const kind = kinds.find(([re]) => re.test(B));
  const rest = B.replace(/^\S+\s*/, "");
  const bm = splitBrandModel(d || rest);
  if (kind) {
    items.push({
      ...item,
      category: kind[1],
      brand: bm.brand ?? "",
      model: bm.brand ? (bm.model ?? "") : "",
      // Without a known brand the text is a provider or a label ("ROUTER TELCONET"), not a model.
      description: bm.brand ? describe(kind[2], bm.brand, bm.model) : clean(`${kind[2]} ${titleCase(d || rest)}`),
      holder: INFRA_HOLDER,
    });
    return;
  }

  stats.warnings.push(`Fila ${n}: equipo no reconocido "${depart}", importado como Otro; revíselo.`);
  items.push({ ...item, category: "Otro", description: titleCase(depart), holder: d });
}

function computerItems(
  r: Reader,
  n: number,
  key: string,
  section: "computers" | "retired",
  branch: string,
  file: string,
  f: { depart: string; type: string; user: string; cpu: string; retired: boolean },
): ItemRow[] {
  const marca = r.get("Q");
  const board = r.get("T");
  const v = r.get("V");
  const w = r.get("W");
  const isLaptop =
    f.type === "LAPTOP" || /LAPTOP|NOTEBOOK|SATELIT|IDEAPAD|[\s_]IDEA[\s_]|THINKPAD|LATITUDE|VOSTRO|INSPIRON|ELITEBOOK|PROBOOK|PAVILION/i.test(marca);
  const category = isLaptop ? "Portátil" : "Escritorio";
  const bm = splitBrandModel(marca);
  const specs: Record<string, string> = {};
  const anydesk = anydeskId(r.get("K"));
  if (anydesk) specs.AnyDesk = anydesk;
  if (f.cpu) specs.CPU = f.cpu;
  if (r.get("S")) specs.RAM = r.get("S");
  if (r.get("U")) specs.Disco = r.get("U");
  if (board) specs["Placa base"] = board;
  const optical = norm(r.get("X"));
  if (/^(DVD|CD)/.test(optical) || optical === "DANADO") {
    specs["Unidad óptica"] = optical === "DANADO" ? "dañada" : titleCase(optical.replace("DANADO", "(dañada)"));
  }

  const holderRaw = f.user;
  const pc: ItemRow = {
    ...blankItem(key, n, section, file),
    category,
    brand: bm.brand ?? "",
    model: bm.model ?? "",
    description: bm.clone ? `${category} (clon${marca ? `, placa ${titleCase(marca)}` : ""})` : describe(category, bm.brand, bm.model),
    serial: extractSerial(board, v, r.get("Y")) ?? "",
    branch,
    area: f.depart,
    holder: f.retired ? "" : holderRaw,
    retired: f.retired ? "sí" : "",
    notes: f.retired && holderRaw ? `Último usuario: ${holderRaw}` : "",
  };
  const out = [pc];

  // Column V: a laptop's screen size or board string, or a desktop's monitor(s).
  const monitors: string[] = [];
  const vNorm = norm(v);
  if (v && !NOTHING.test(vNorm)) {
    if (isLaptop && screenSize(v)) specs.Pantalla = screenSize(v)!;
    else if (/[/#]/.test(v) && !MONITOR.test(vNorm)) specs.Placa = v;
    else monitors.push(...v.split("+").map(clean).filter(Boolean));
  }

  // Column W: UPS / regulator; sometimes a monitor typed one column to the right.
  const wNorm = norm(w);
  let ups: ItemRow | null = null;
  if (w && !NOTHING.test(wNorm)) {
    if (/CARGADOR/.test(wNorm)) specs.Cargador = titleCase(w);
    else if (MONITOR.test(wNorm) && !monitors.length) monitors.push(w);
    else {
      const damaged = /DANAD/.test(wNorm);
      const ubm = splitBrandModel(wNorm.replace(/DANADO/, "").trim());
      const what = /REGULADOR/.test(wNorm) ? "Regulador de voltaje" : "UPS";
      ups = {
        ...blankItem(`${key}-UP`, n, section, file),
        category: "UPS / Regulador",
        brand: ubm.brand ?? "",
        model: ubm.brand ? (ubm.model ?? "").replace(/REGULADOR/i, "").trim() : "",
        description: describe(what, ubm.brand, null),
        branch,
        area: f.depart,
        retired: damaged ? "sí" : "",
        condition: damaged ? "Dañado" : "",
        notes: damaged ? `Estaba con ${key}` : "",
      };
    }
  }

  if (f.retired) {
    // Retired PCs keep their old monitor/UPS as specs: nothing to attach to.
    if (monitors.length) specs.Monitor = monitors.join(" + ");
    if (ups) specs.UPS = clean(`${ups.brand} ${ups.description}`);
  } else {
    monitors.forEach((m, i) => {
      const size = screenSize(m);
      const mbm = size ? { brand: null, model: null } : splitBrandModel(m.replace(/^(LG)-\s*/i, "$1 "));
      out.push({
        ...blankItem(`${key}-MN${monitors.length > 1 ? i + 1 : ""}`, n, section, file),
        category: "Monitor",
        brand: mbm.brand ?? "",
        model: mbm.model ?? "",
        description: describe("Monitor", mbm.brand, mbm.model),
        specs: size ? specsString({ Tamaño: size }) : "",
        branch,
        area: f.depart,
        attachTo: key,
      });
    });
    if (ups) out.push(ups.retired ? ups : { ...ups, attachTo: key });
  }

  pc.specs = specsString(specs);
  return out;
}

// ---------- Printers ----------

function printerModel(text: string) {
  const bm = splitBrandModel(text);
  if (!bm.model) return bm;
  // Keep the model up to its first token with a digit: "4200 QUITO" → "4200", "MA 5500" → "MA 5500".
  const tokens = bm.model.split(" ");
  const i = tokens.findIndex((t) => /\d/.test(t));
  return { ...bm, model: i >= 0 ? tokens.slice(0, i + 1).join(" ") : bm.model };
}

function parsePrinterRow(r: Reader, n: number, key: string, file: string, items: ItemRow[], contracts: Set<string>) {
  const type = norm(r.get("B"));
  const bm = printerModel(r.get("D"));
  const place = r.get("K");
  const damaged = /DANAD/.test(norm(r.get("C"))) || /DANAD/.test(norm(place));
  const placeBranch = branchIn(place);
  const year = type.match(/CONTRATO\s+(\d{4})/)?.[1];
  if (year) contracts.add(year);
  const ownership = year ? "Arrendado" : /OUTS?OU?RC/.test(type) ? "Tercerizado" : "Propio";
  const holder = damaged ? "" : placeBranch && norm(place) === norm(placeBranch) ? `Agencia ${placeBranch}` : place;
  items.push({
    ...blankItem(key, n, "printers", file),
    category: "Impresora",
    brand: bm.brand ?? "",
    model: bm.model ?? "",
    description: describe("Impresora", bm.brand, bm.model),
    serial: bareSerial(r.get("Q")) ?? "",
    branch: placeBranch ?? "Guayaquil",
    area: placeBranch ? "" : damaged ? "" : place,
    holder,
    retired: damaged ? "sí" : "",
    condition: damaged ? "Dañada" : "",
    ownership,
    contract: year ? PRINTER_CONTRACT(year) : "",
  });
}

function parseDamagedPrinterRow(r: Reader, n: number, key: string, file: string, items: ItemRow[]) {
  const label = r.get("B");
  const area = clean(label.replace(/^IMPRESORA\s*-?\s*/i, ""));
  const bm = printerModel(r.get("C").replace(/\s*-\s*/g, " "));
  items.push({
    ...blankItem(key, n, "damaged", file),
    category: "Impresora",
    brand: bm.brand ?? "",
    model: bm.model ?? "",
    description: describe("Impresora", bm.brand, bm.model),
    branch: branchIn(area) ?? "Guayaquil",
    retired: "sí",
    condition: "Dañada",
    notes: area ? `Lo usaba ${titleCase(area)}` : "",
  });
}

// ---------- Scanners ----------

function parseScannerRow(r: Reader, n: number, key: string, file: string, items: ItemRow[]) {
  const bm = splitBrandModel(r.get("B"));
  const maintenance = r.get("C");
  const date = excelDate(maintenance);
  const specs: Record<string, string> = {};
  if (date) specs["Último mantenimiento"] = isoDay(date);
  else if (/^\d{4}$/.test(maintenance)) specs["Último mantenimiento"] = maintenance;
  else if (/REQUI?ER/i.test(maintenance)) specs.Mantenimiento = "Requerido";
  items.push({
    ...blankItem(key, n, "scanners", file),
    category: "Escáner",
    brand: bm.brand ?? "",
    model: bm.model ?? "",
    description: describe("Escáner", bm.brand, bm.model),
    specs: specsString(specs),
    branch: branchIn(r.get("K")) ?? "Guayaquil",
    holder: r.get("D"),
  });
}

// ---------- Licences ----------

function parseLicenceRow(r: Reader, n: number, key: string, file: string, services: ServiceRow[]) {
  const name = r.get("B");
  if (!name) return;
  const detail = r.get("C");
  const B = norm(name);
  const type = B.startsWith("SSL")
    ? "SSL"
    : B.startsWith("DOMINIO")
      ? "DOMAIN"
      : /CPANEL|HOSTING|SERVIDOR/.test(B)
        ? "HOSTING"
        : "LICENSE";
  const renew = r.get("K");
  const date = excelDate(renew);
  const obs = r.get("O");
  const years = norm(obs).match(/(\d+)\s*ANOS?/)?.[1];
  const billingMonths = /MENSUAL/i.test(renew) ? "1" : years ? String(Number(years) * 12) : date ? "12" : "";
  const price = cents(r.get("L"));
  services.push({
    ...blankService(key, `${file} fila ${n}`),
    type,
    name: type === "LICENSE" && detail ? `${name} (${detail})` : name,
    identifier: name.match(/[a-z0-9-]+(\.[a-z0-9-]+)+/i)?.[0] ?? "",
    vendor: titleCase(r.get("E")),
    cost: price != null ? (price / 100).toFixed(2) : "",
    billingMonths,
    renewsAt: isoDay(date),
    paymentMethod: r.get("M"),
    status: /YA NO SE CONTRATA/i.test(norm(obs)) ? "Cancelado" : "Activo",
    details: type !== "LICENSE" && detail ? specsString({ Uso: detail }) : "",
    notes: obs,
  });
}

// ---------- Miscellaneous equipment ----------

const MISC_KINDS: [RegExp, string, string][] = [
  [/^(SWICH|SWITCH)/, "Redes", "Switch"],
  [/^ROUTER/, "Redes", "Router"],
  [/^(CAMARA|DETECTOR|DETECTORES|VIDEOPORTERO|DVR)/, "CCTV / Seguridad", ""],
  [/^(DVD|PARLANTES|AUDIFONOS|DISIPADOR|TECLADO|MOUSE)/, "Periférico", ""],
];

function parseMiscRow(r: Reader, n: number, key: string, file: string, items: ItemRow[]) {
  const label = r.get("B");
  const m = norm(label).match(/^(\d+)\s+(.*)$/);
  const qty = m ? Math.min(Number(m[1]), 20) : 1;
  const what = m ? m[2] : norm(label);
  const kind = MISC_KINDS.find(([re]) => re.test(what));
  const tokens = what.split(" ");
  const brandAt = tokens.findIndex((_, i) => splitBrandModel(tokens.slice(i).join(" ")).brand);
  const brand = brandAt > 0 ? splitBrandModel(tokens.slice(brandAt).join(" ")).brand : null;
  const name = titleCase((brandAt > 0 ? tokens.slice(0, brandAt) : tokens).join(" ").replace(/^SWICH/, "SWITCH"))
    .replace(/^Detectores/, "Detector")
    .replace(/^Detector De/, "Detector de");
  const modelCell = r.get("C");
  const model = /^SN$/i.test(modelCell) ? "" : modelCell;
  const serialCell = r.get("D");
  const serial = extractSerial(serialCell) ?? "";
  for (let i = 1; i <= qty; i++) {
    items.push({
      ...blankItem(qty > 1 ? `${key}-${i}` : key, n, "misc", file),
      category: kind?.[1] ?? "Otro",
      brand: brand ?? "",
      model,
      description: clean(`${kind?.[2] && !name.startsWith(kind[2]) ? kind[2] + " " : ""}${name} ${brand ?? ""}`),
      serial: qty > 1 ? "" : serial,
      area: "BODEGA SISTEMAS",
      notes: serialCell && !serial && !/^SN$/i.test(serialCell) ? titleCase(serialCell) : "",
    });
  }
}

// ---------- Serials ----------

/** A serial must be unique: repeated ones are cleared and reported. */
function dedupeSerials(items: ItemRow[], stats: ParseStats) {
  const byserial = new Map<string, ItemRow[]>();
  for (const it of items) if (it.serial) byserial.set(it.serial, [...(byserial.get(it.serial) ?? []), it]);
  for (const [serial, list] of byserial) {
    if (list.length < 2) continue;
    stats.warnings.push(`La serie ${serial} aparece en ${list.map((i) => i.key).join(", ")}; se borró en todos.`);
    for (const it of list) {
      it.serial = "";
      it.notes = clean(`${it.notes} La serie ${serial} estaba repetida en la hoja.`);
    }
  }
}
