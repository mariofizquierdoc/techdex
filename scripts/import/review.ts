import ExcelJS from "exceljs";
import { addTable, readTable, readWorkbook, type Column } from "./xlsx";

/**
 * The review workbook (import/review.xlsx): what extract proposes and the person edits before load.
 * Every field is text so the sheets round-trip through Excel unchanged.
 */

export type ItemRow = {
  key: string;
  source: string;
  section: string;
  category: string;
  description: string;
  brand: string;
  model: string;
  serial: string;
  /** "CPU: Core i5; RAM: 8 GB" */
  specs: string;
  branch: string;
  area: string;
  holder: string;
  retired: string;
  condition: string;
  ownership: string;
  contract: string;
  attachTo: string;
  mergeInto: string;
  skip: string;
  notes: string;
};

export type ServiceRow = {
  key: string;
  source: string;
  type: string;
  name: string;
  identifier: string;
  vendor: string;
  contract: string;
  branch: string;
  holder: string;
  cost: string;
  billingMonths: string;
  renewsAt: string;
  paymentMethod: string;
  status: string;
  details: string;
  notes: string;
  skip: string;
};

export type HolderRow = { holder: string; items: string; services: string; branches: string; match: string; hint: string };
export type AreaRow = { branch: string; area: string; items: string; location: string };
export type PersonRow = { name: string; email: string; department: string; jobTitle: string; branch: string };

export type Review = { items: ItemRow[]; services: ServiceRow[]; holders: HolderRow[]; areas: AreaRow[]; people: PersonRow[] };

/** Sheet names: the current (Spanish) one first, then older names still accepted. */
export const SHEETS = {
  howTo: ["Instrucciones", "How to"],
  items: ["Equipos", "Items"],
  services: ["Servicios", "Services"],
  holders: ["Responsables", "Holders"],
  areas: ["Áreas", "Areas"],
  people: ["Personas", "People"],
};

export const ITEM_COLUMNS: Column<ItemRow>[] = [
  { key: "key", header: "Clave", aliases: ["Key"], width: 14 },
  { key: "source", header: "Origen", aliases: ["Source"], width: 22 },
  { key: "section", header: "Sección", aliases: ["Section"], width: 14 },
  { key: "category", header: "Categoría", aliases: ["Category"], width: 16 },
  { key: "description", header: "Descripción", aliases: ["Description"], width: 34 },
  { key: "brand", header: "Marca", aliases: ["Brand"], width: 12 },
  { key: "model", header: "Modelo", aliases: ["Model"], width: 24 },
  { key: "serial", header: "N.º de serie", aliases: ["Serial"], width: 16 },
  { key: "specs", header: "Especificaciones", aliases: ["Specs"], width: 50 },
  { key: "branch", header: "Sucursal", aliases: ["Branch"], width: 12 },
  { key: "area", header: "Área", aliases: ["Area"], width: 20 },
  { key: "holder", header: "Responsable", aliases: ["Holder"], width: 22 },
  { key: "retired", header: "De baja", aliases: ["Retired"], width: 9 },
  { key: "condition", header: "Condición", aliases: ["Condition"], width: 16 },
  { key: "ownership", header: "Propiedad", aliases: ["Ownership"], width: 12 },
  { key: "contract", header: "Contrato", aliases: ["Contract"], width: 24 },
  { key: "attachTo", header: "Vincular a", aliases: ["Attach to"], width: 12 },
  { key: "mergeInto", header: "Unir a", aliases: ["Merge into"], width: 12 },
  { key: "skip", header: "Omitir", aliases: ["Skip"], width: 7 },
  { key: "notes", header: "Notas", aliases: ["Notes"], width: 40 },
];

export const SERVICE_COLUMNS: Column<ServiceRow>[] = [
  { key: "key", header: "Clave", aliases: ["Key"], width: 16 },
  { key: "source", header: "Origen", aliases: ["Source"], width: 26 },
  { key: "type", header: "Tipo", aliases: ["Type"], width: 14 },
  { key: "name", header: "Nombre", aliases: ["Name"], width: 30 },
  { key: "identifier", header: "Identificador", aliases: ["Identifier"], width: 18 },
  { key: "vendor", header: "Proveedor", aliases: ["Vendor"], width: 14 },
  { key: "contract", header: "Contrato", aliases: ["Contract"], width: 26 },
  { key: "branch", header: "Sucursal", aliases: ["Branch"], width: 12 },
  { key: "holder", header: "Responsable", aliases: ["Holder"], width: 22 },
  { key: "cost", header: "Costo", aliases: ["Cost"], width: 10 },
  { key: "billingMonths", header: "Meses por pago", aliases: ["Billing months"], width: 9 },
  { key: "renewsAt", header: "Renueva", aliases: ["Renews"], width: 12 },
  { key: "paymentMethod", header: "Forma de pago", aliases: ["Payment"], width: 12 },
  { key: "status", header: "Estado", aliases: ["Status"], width: 12 },
  { key: "details", header: "Detalles", aliases: ["Details"], width: 24 },
  { key: "notes", header: "Notas", aliases: ["Notes"], width: 30 },
  { key: "skip", header: "Omitir", aliases: ["Skip"], width: 7 },
];

export const HOLDER_COLUMNS: Column<HolderRow>[] = [
  { key: "holder", header: "Responsable", aliases: ["Holder"], width: 28 },
  { key: "items", header: "Equipos", aliases: ["Items"], width: 7 },
  { key: "services", header: "Servicios", aliases: ["Services"], width: 9 },
  { key: "branches", header: "Sucursales", aliases: ["Branches"], width: 20 },
  { key: "match", header: "Corresponde a", aliases: ["Match"], width: 36 },
  { key: "hint", header: "Sugerencia", aliases: ["Hint"], width: 50 },
];

export const AREA_COLUMNS: Column<AreaRow>[] = [
  { key: "branch", header: "Sucursal", aliases: ["Branch"], width: 12 },
  { key: "area", header: "Área", aliases: ["Area"], width: 28 },
  { key: "items", header: "Equipos", aliases: ["Items"], width: 7 },
  { key: "location", header: "Ubicación", aliases: ["Location"], width: 24 },
];

export const PEOPLE_COLUMNS: Column<PersonRow>[] = [
  { key: "name", header: "Nombre", aliases: ["Name"], width: 32 },
  { key: "email", header: "Correo", aliases: ["Email"], width: 32 },
  { key: "department", header: "Departamento", aliases: ["Department"], width: 18 },
  { key: "jobTitle", header: "Cargo", aliases: ["Job title"], width: 24 },
  { key: "branch", header: "Sucursal", aliases: ["Branch"], width: 12 },
];

const HOW_TO = [
  "Cómo revisar este libro",
  "",
  "Equipos: una fila por equipo a crear. Corrija lo que esté mal; escriba sí en Omitir para dejar fuera una fila,",
  "  o la Clave de otra fila en Unir a cuando ambas filas son el mismo equipo.",
  "  Vincular a: la Clave del PC al que pertenece un monitor o UPS (desde entonces lo acompaña).",
  "  De baja: sí importa el equipo como dado de baja. Especificaciones: Nombre: valor; Nombre: valor.",
  "  Propiedad: Propio, Arrendado o Tercerizado.",
  "Responsables: cada texto de responsable encontrado. Corresponde a indica quién es:",
  "  persona:<correo>  (debe estar en Personas)   departamento:<nombre>   bodega   (vacío = aún sin decidir)",
  "  Los equipos cuyo responsable no tiene correspondencia detienen la carga; los servicios quedan sin responsable.",
  "Áreas: la ubicación (dentro de la sucursal) en la que se convierte cada área. Vacío = sin ubicación.",
  "Servicios: líneas, contratos, licencias. Contrato = el Nombre de la fila del contrato padre.",
  "  Estado: Activo, Por reponer, Por dar de baja, Cancelado.",
  "Personas: la lista de personas; el correo es obligatorio.",
  "",
  "Nunca escriba contraseñas ni claves en este libro: el importador no las guarda.",
];

export async function writeReview(path: string, review: Review) {
  const wb = new ExcelJS.Workbook();
  const help = wb.addWorksheet(SHEETS.howTo[0]);
  help.getColumn(1).width = 110;
  HOW_TO.forEach((line, i) => (help.getCell(i + 1, 1).value = line));
  help.getRow(1).font = { bold: true, size: 13 };
  addTable(wb, SHEETS.items[0], ITEM_COLUMNS, review.items);
  addTable(wb, SHEETS.services[0], SERVICE_COLUMNS, review.services);
  addTable(wb, SHEETS.holders[0], HOLDER_COLUMNS, review.holders);
  addTable(wb, SHEETS.areas[0], AREA_COLUMNS, review.areas);
  addTable(wb, SHEETS.people[0], PEOPLE_COLUMNS, review.people);
  await wb.xlsx.writeFile(path);
}

export async function readReview(path: string): Promise<Review> {
  const sheets = await readWorkbook(path);
  const nonEmpty = <T extends Record<string, string>>(rows: T[]) => rows.filter((r) => Object.values(r).some(Boolean));
  return {
    items: nonEmpty(readTable(sheets, SHEETS.items, ITEM_COLUMNS)),
    services: nonEmpty(readTable(sheets, SHEETS.services, SERVICE_COLUMNS)),
    holders: nonEmpty(readTable(sheets, SHEETS.holders, HOLDER_COLUMNS)),
    areas: nonEmpty(readTable(sheets, SHEETS.areas, AREA_COLUMNS)),
    people: nonEmpty(readTable(sheets, SHEETS.people, PEOPLE_COLUMNS)),
  };
}

export const yes = (v: string) => /^(y|yes|si|sí|x|1|true)$/i.test(v.trim());

export function parseSpecs(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of s.split(";")) {
    const i = part.indexOf(":");
    if (i <= 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k && v) out[k] = v;
  }
  return out;
}

export const specsString = (specs: Record<string, string>) =>
  Object.entries(specs)
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}: ${v}`)
    .join("; ");
