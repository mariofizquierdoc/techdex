import { readFileSync } from "node:fs";
import { parseInventory } from "./parse-inventory";
import { parseLines } from "./parse-lines";
import { parseSpecs, type AreaRow, type HolderRow, type ItemRow, type PersonRow, type Review, type ServiceRow } from "./review";
import { BRANCHES, branchIn, clean, nameMatches, norm, STORAGE_HOLDER, titleCase } from "./text";
import { readWorkbook, type Sheet } from "./xlsx";

// ---------- People list ----------

const PEOPLE_HEADERS: Record<keyof PersonRow, RegExp> = {
  name: /^(name|nombre|nombres|nombre completo|full name)$/i,
  email: /^(email|e-mail|correo|correo electronico|mail)$/i,
  department: /^(department|departamento|area|área)$/i,
  jobTitle: /^(job title|cargo|puesto|title)$/i,
  branch: /^(branch|sucursal|ciudad|agencia)$/i,
};

/** Minimal CSV reader: quoted fields, "" escapes, comma or semicolon delimiter (Excel in Spanish uses ;). */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] ?? "";
  const delim = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field || row.length) rows.push([...row, field]);
  return rows.filter((r) => r.some((c) => c.trim()));
}

export function peopleFromTable(table: string[][]): PersonRow[] {
  const [header, ...rows] = table;
  if (!header) return [];
  const idx = {} as Record<keyof PersonRow, number>;
  for (const key of Object.keys(PEOPLE_HEADERS) as (keyof PersonRow)[]) {
    idx[key] = header.findIndex((h) => PEOPLE_HEADERS[key].test(clean(h)));
  }
  if (idx.name < 0 || idx.email < 0) throw new Error("La lista de personas necesita al menos las columnas Nombre y Correo");
  return rows.map((r) => {
    const get = (k: keyof PersonRow) => (idx[k] >= 0 ? clean(r[idx[k]]) : "");
    const branch = get("branch");
    return {
      name: get("name"),
      email: get("email").toLowerCase(),
      department: get("department"),
      jobTitle: get("jobTitle"),
      branch: branchIn(branch) ?? branch,
    };
  });
}

export async function readPeople(path: string): Promise<PersonRow[]> {
  if (/\.xlsx$/i.test(path)) {
    const [sheet] = await readWorkbook(path);
    const rows = [...(sheet?.rows.entries() ?? [])].sort((a, b) => a[0] - b[0]);
    const cols = [...new Set(rows.flatMap(([, r]) => Object.keys(r)))].sort((a, b) => a.length - b.length || a.localeCompare(b));
    return peopleFromTable(rows.map(([, r]) => cols.map((c) => r[c] ?? "")));
  }
  return peopleFromTable(parseCsv(readFileSync(path, "utf8")));
}

// ---------- Proposals ----------

export function proposeHolder(holder: string, people: PersonRow[], areaNames: Set<string> = new Set()): { match: string; hint: string } {
  const h = norm(holder);
  if (STORAGE_HOLDER.test(h)) return { match: "bodega", hint: "Significa que nadie lo tiene" };
  const depts = [...new Set(people.map((p) => p.department).filter(Boolean))];
  const dept = depts.find((d) => norm(d) === h);
  if (dept) return { match: `departamento:${dept}`, hint: "Mismo nombre que un departamento de la lista de personas" };
  if (h === "SISTEMAS") return { match: "departamento:Sistemas", hint: "Infraestructura de la sucursal, a cargo de Sistemas" };
  const found = people.filter((p) => p.name && nameMatches(holder, p.name));
  if (found.length === 1) return { match: `persona:${found[0].email}`, hint: `Coincide con ${found[0].name}` };
  if (found.length > 1) return { match: "", hint: `Ambiguo: ${found.map((p) => p.name).join(" / ")}` };
  if (areaNames.has(h) && !/^(GERENTE|JEFE|ASISTENTE|SALA|BODEGA)/.test(h)) {
    return { match: `departamento:${titleCase(holder)}`, hint: "Mismo texto que un área (DEPART); se creará un departamento con ese nombre" };
  }
  if (/^AGENCIA /.test(h)) return { match: "", hint: "Equipo de la sucursal: elija el departamento que lo usa, o bodega" };
  return { match: "", hint: people.length ? "Sin coincidencias en la lista de personas" : "Aún no se entregó la lista de personas" };
}

export function buildHolders(items: ItemRow[], services: ServiceRow[], people: PersonRow[]): HolderRow[] {
  const areaNames = new Set(items.map((i) => norm(i.area)).filter(Boolean));
  const map = new Map<string, { holder: string; items: number; services: number; branches: Set<string> }>();
  const add = (holder: string, branch: string, kind: "items" | "services") => {
    if (!holder) return;
    const k = norm(holder);
    const e = map.get(k) ?? { holder, items: 0, services: 0, branches: new Set<string>() };
    e[kind]++;
    if (branch) e.branches.add(branch);
    map.set(k, e);
  };
  for (const i of items) if (!i.retired && !i.attachTo) add(i.holder, i.branch, "items");
  for (const s of services) add(s.holder, s.branch, "services");
  return [...map.values()]
    .sort((a, b) => a.holder.localeCompare(b.holder))
    .map((e) => ({
      holder: e.holder,
      items: String(e.items),
      services: String(e.services),
      branches: [...e.branches].join(", "),
      ...proposeHolder(e.holder, people, areaNames),
    }));
}

export function buildAreas(items: ItemRow[]): AreaRow[] {
  const map = new Map<string, AreaRow>();
  for (const i of items) {
    if (!i.area || i.retired) continue;
    const k = `${i.branch}|${norm(i.area)}`;
    const e = map.get(k);
    if (e) {
      e.items = String(Number(e.items) + 1);
      continue;
    }
    const a = norm(i.area);
    const location = a.startsWith("BODEGA")
      ? "Bodega Sistemas"
      : i.branch !== "Guayaquil"
        ? "Agencia"
        : JOB_TITLE.test(a) || BRANCHES.some((b) => norm(b) === a)
          ? ""
          : titleCase(i.area);
    map.set(k, { branch: i.branch, area: i.area, items: "1", location });
  }
  return [...map.values()].sort((a, b) => a.branch.localeCompare(b.branch) || a.area.localeCompare(b.area));
}
const JOB_TITLE = /^(GERENTE|JEFE|ASISTENTE|VENDEDOR|AUXILIAR|COORDINADOR)/;

/** Pairs of rows that look like the same device: same AnyDesk ID or same serial. */
export function findDuplicates(items: ItemRow[]): string[] {
  const out: string[] = [];
  const group = (label: string, keyOf: (i: ItemRow) => string | undefined) => {
    const m = new Map<string, ItemRow[]>();
    for (const i of items) {
      const k = keyOf(i);
      if (k) m.set(k, [...(m.get(k) ?? []), i]);
    }
    for (const [k, list] of m) {
      if (list.length > 1) out.push(`- ${label} ${k}: ${list.map((i) => `${i.key} (${i.source.replace(/^.* fila /, "fila ")}, ${i.description}${i.retired ? ", de baja" : ""})`).join(" · ")}`);
    }
  };
  group("AnyDesk", (i) => parseSpecs(i.specs).AnyDesk);
  group("Mismo responsable y modelo:", (i) => (i.holder && i.model && !i.retired ? `${norm(i.holder)} / ${i.model}` : undefined));
  return out;
}

// ---------- Report ----------

export type ExtractResult = { review: Review; report: string };

export function extract(inventoryRows: Sheet["rows"], lineSheets: Sheet[], people: PersonRow[], files: { inventory: string; lines: string }): ExtractResult {
  const inv = parseInventory(inventoryRows, files.inventory);
  const lines = parseLines(lineSheets, files.lines);
  const items = inv.items;
  const services = [...inv.services, ...lines.services];
  const holders = buildHolders(items, services, people);
  const areas = buildAreas(items);
  const review: Review = { items, services, holders, areas, people };

  const byCategory = new Map<string, number>();
  for (const i of items) byCategory.set(i.category, (byCategory.get(i.category) ?? 0) + 1);
  const unresolved = holders.filter((h) => !h.match);
  const dupes = findDuplicates(items);
  const dropped = inv.stats.dropped + lines.stats.dropped;
  const addresses = (inv.stats.addresses ?? 0) + (lines.stats.addresses ?? 0);
  const peopleIssues = people.filter((p) => !p.email || !p.name).length;

  const report = [
    "# Informe de revisión de la importación",
    "",
    `Generado el ${new Date().toISOString().slice(0, 16).replace("T", " ")} a partir de ${files.inventory} y ${files.lines}.`,
    "",
    "## Filas leídas",
    ...Object.entries({ ...inv.stats.sections, ...lines.stats.sections }).map(([k, v]) => `- ${k}: ${v}`),
    "",
    `**${items.length} equipos** (${items.filter((i) => i.retired).length} dados de baja, ${items.filter((i) => i.attachTo).length} vinculados a un PC) y **${services.length} servicios**.`,
    "",
    "## Equipos por categoría",
    ...[...byCategory].sort((a, b) => b[1] - a[1]).map(([k, v]) => `- ${k}: ${v}`),
    "",
    "## Omitido a propósito",
    `- ${dropped} celda(s) parecían contraseñas, claves o usuarios y se descartaron. Sus valores no aparecen en ninguna salida.`,
    "- No se leyeron las columnas E–J (IP, Office, correo, antivirus, WhatsApp) ni L–P (activación y licencias de Windows/Office) de los bloques de computadoras.",
    `- ${addresses} celda(s) tenían direcciones IP o rutas de red y se descartaron; no se leyeron las columnas de IP de las impresoras.`,
    "",
    "## Posibles duplicados",
    dupes.length ? "¿El mismo equipo listado dos veces? Escriba la Clave de la fila que se conserva en **Unir a**, o **sí** en Omitir." : "No se encontraron.",
    ...dupes,
    "",
    "## Responsables por decidir",
    unresolved.length
      ? `${unresolved.length} responsable(s) aún sin correspondencia (hoja Responsables). Los equipos con un responsable sin correspondencia detienen la carga.`
      : "Todos los responsables tienen correspondencia.",
    ...unresolved.map((h) => `- ${h.holder} (${h.items} equipos, ${h.services} servicios${h.branches ? `, ${h.branches}` : ""}): ${h.hint}`),
    "",
    "## Lista de personas",
    people.length ? `${people.length} personas${peopleIssues ? `, ${peopleIssues} sin nombre o correo (corríjalas antes de cargar)` : ""}.` : "No se entregó lista de personas: vuelva a ejecutar extract con --people.",
    "",
    "## Advertencias",
    ...(inv.stats.warnings.length || lines.stats.warnings.length ? [...inv.stats.warnings, ...lines.stats.warnings].map((w) => `- ${w}`) : ["Ninguna."]),
    "",
  ].join("\n");

  return { review, report };
}
