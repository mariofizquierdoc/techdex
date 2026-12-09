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

export const ITEM_COLUMNS: Column<ItemRow>[] = [
  { key: "key", header: "Key", width: 14 },
  { key: "source", header: "Source", width: 22 },
  { key: "section", header: "Section", width: 14 },
  { key: "category", header: "Category", width: 16 },
  { key: "description", header: "Description", width: 34 },
  { key: "brand", header: "Brand", width: 12 },
  { key: "model", header: "Model", width: 24 },
  { key: "serial", header: "Serial", width: 16 },
  { key: "specs", header: "Specs", width: 50 },
  { key: "branch", header: "Branch", width: 12 },
  { key: "area", header: "Area", width: 20 },
  { key: "holder", header: "Holder", width: 22 },
  { key: "retired", header: "Retired", width: 9 },
  { key: "condition", header: "Condition", width: 16 },
  { key: "ownership", header: "Ownership", width: 12 },
  { key: "contract", header: "Contract", width: 24 },
  { key: "attachTo", header: "Attach to", width: 12 },
  { key: "mergeInto", header: "Merge into", width: 12 },
  { key: "skip", header: "Skip", width: 7 },
  { key: "notes", header: "Notes", width: 40 },
];

export const SERVICE_COLUMNS: Column<ServiceRow>[] = [
  { key: "key", header: "Key", width: 16 },
  { key: "source", header: "Source", width: 26 },
  { key: "type", header: "Type", width: 14 },
  { key: "name", header: "Name", width: 30 },
  { key: "identifier", header: "Identifier", width: 18 },
  { key: "vendor", header: "Vendor", width: 14 },
  { key: "contract", header: "Contract", width: 26 },
  { key: "branch", header: "Branch", width: 12 },
  { key: "holder", header: "Holder", width: 22 },
  { key: "cost", header: "Cost", width: 10 },
  { key: "billingMonths", header: "Billing months", width: 9 },
  { key: "renewsAt", header: "Renews", width: 12 },
  { key: "paymentMethod", header: "Payment", width: 12 },
  { key: "status", header: "Status", width: 12 },
  { key: "details", header: "Details", width: 24 },
  { key: "notes", header: "Notes", width: 30 },
  { key: "skip", header: "Skip", width: 7 },
];

export const HOLDER_COLUMNS: Column<HolderRow>[] = [
  { key: "holder", header: "Holder", width: 28 },
  { key: "items", header: "Items", width: 7 },
  { key: "services", header: "Services", width: 9 },
  { key: "branches", header: "Branches", width: 20 },
  { key: "match", header: "Match", width: 36 },
  { key: "hint", header: "Hint", width: 50 },
];

export const AREA_COLUMNS: Column<AreaRow>[] = [
  { key: "branch", header: "Branch", width: 12 },
  { key: "area", header: "Area", width: 28 },
  { key: "items", header: "Items", width: 7 },
  { key: "location", header: "Location", width: 24 },
];

export const PEOPLE_COLUMNS: Column<PersonRow>[] = [
  { key: "name", header: "Name", width: 32 },
  { key: "email", header: "Email", width: 32 },
  { key: "department", header: "Department", width: 18 },
  { key: "jobTitle", header: "Job title", width: 24 },
  { key: "branch", header: "Branch", width: 12 },
];

const HOW_TO = [
  "How to review this workbook",
  "",
  "Items: one row per item to create. Fix anything wrong; put yes in Skip to leave a row out,",
  "  or the Key of another row in Merge into when both rows are the same device.",
  "  Attach to: the Key of the PC a monitor or UPS belongs to (it then follows the PC).",
  "  Retired: yes imports the item as retired. Specs: Name: value; Name: value.",
  "Holders: every holder text found. Match says who it is:",
  "  person:<email>  (must be in People)   department:<name>   storage   (blank = not decided yet)",
  "  Items whose holder has no match stop the load; services just start with no holder.",
  "Areas: the location (inside the branch) each area becomes. Blank = no location.",
  "Services: lines, contracts, licences. Contract = the Name of the parent contract row.",
  "  Status: Active, To replace, To cancel, Cancelled.",
  "People: the people list; email is required.",
  "",
  "Never type passwords or keys into this workbook: the importer does not store them.",
];

export async function writeReview(path: string, review: Review) {
  const wb = new ExcelJS.Workbook();
  const help = wb.addWorksheet("How to");
  help.getColumn(1).width = 110;
  HOW_TO.forEach((line, i) => (help.getCell(i + 1, 1).value = line));
  help.getRow(1).font = { bold: true, size: 13 };
  addTable(wb, "Items", ITEM_COLUMNS, review.items);
  addTable(wb, "Services", SERVICE_COLUMNS, review.services);
  addTable(wb, "Holders", HOLDER_COLUMNS, review.holders);
  addTable(wb, "Areas", AREA_COLUMNS, review.areas);
  addTable(wb, "People", PEOPLE_COLUMNS, review.people);
  await wb.xlsx.writeFile(path);
}

export async function readReview(path: string): Promise<Review> {
  const sheets = await readWorkbook(path);
  const nonEmpty = <T extends Record<string, string>>(rows: T[]) => rows.filter((r) => Object.values(r).some(Boolean));
  return {
    items: nonEmpty(readTable(sheets, "Items", ITEM_COLUMNS)),
    services: nonEmpty(readTable(sheets, "Services", SERVICE_COLUMNS)),
    holders: nonEmpty(readTable(sheets, "Holders", HOLDER_COLUMNS)),
    areas: nonEmpty(readTable(sheets, "Areas", AREA_COLUMNS)),
    people: nonEmpty(readTable(sheets, "People", PEOPLE_COLUMNS)),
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
