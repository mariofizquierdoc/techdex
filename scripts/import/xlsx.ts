import ExcelJS from "exceljs";
import { clean } from "./text";

/** A sheet as Excel row number → { column letter → text }. Row numbers match what Excel shows. */
export type SheetRows = Map<number, Record<string, string>>;
export type Sheet = { name: string; rows: SheetRows };

function cellText(v: ExcelJS.CellValue): string {
  if (v == null) return "";
  if (v instanceof Date) {
    // exceljs gives dates as UTC midnight.
    return `${v.getUTCFullYear()}-${String(v.getUTCMonth() + 1).padStart(2, "0")}-${String(v.getUTCDate()).padStart(2, "0")}`;
  }
  if (typeof v === "number") return String(Math.round(v * 1e6) / 1e6);
  if (typeof v === "string" || typeof v === "boolean") return String(v);
  if ("richText" in v) return v.richText.map((t) => t.text).join("");
  if ("text" in v && typeof v.text === "string") return v.text; // hyperlink
  if ("result" in v) return cellText((v.result ?? null) as ExcelJS.CellValue); // formula
  return "";
}

const colLetters = (address: string) => address.replace(/\d+/g, "");

export async function readWorkbook(path: string): Promise<Sheet[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path);
  return wb.worksheets.map((ws) => {
    const rows: SheetRows = new Map();
    ws.eachRow({ includeEmpty: false }, (row, n) => {
      const cells: Record<string, string> = {};
      row.eachCell({ includeEmpty: false }, (cell) => {
        // exceljs repeats a merged cell's value in every cell it covers; keep it only in the first.
        if (cell.isMerged && cell.master.address !== cell.address) return;
        const t = clean(cellText(cell.value));
        if (t) cells[colLetters(cell.address)] = t;
      });
      if (Object.keys(cells).length) rows.set(n, cells);
    });
    return { name: ws.name.trim(), rows };
  });
}

// ---------- Tables (review workbook) ----------

export type Column<T> = { key: keyof T & string; header: string; width?: number };

/** Adds a sheet with a bold, frozen header row and filters. */
export function addTable<T extends Record<string, string>>(wb: ExcelJS.Workbook, name: string, columns: Column<T>[], rows: T[]) {
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = columns.map((c) => ({ header: c.header, key: c.key, width: c.width ?? 16 }));
  ws.getRow(1).font = { bold: true };
  for (const r of rows) ws.addRow(r);
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  return ws;
}

/** Reads a table written by addTable, matching columns by header text so reordering is fine. */
export function readTable<T extends Record<string, string>>(sheets: Sheet[], name: string, columns: Column<T>[]): T[] {
  const sheet = sheets.find((s) => s.name.toLowerCase() === name.toLowerCase());
  if (!sheet) throw new Error(`The review workbook has no "${name}" sheet`);
  const [headerRow, ...dataRows] = [...sheet.rows.entries()].sort((a, b) => a[0] - b[0]);
  if (!headerRow) return [];
  const colOf = new Map(Object.entries(headerRow[1]).map(([col, text]) => [text.toLowerCase(), col]));
  const missing = columns.filter((c) => !colOf.has(c.header.toLowerCase()));
  if (missing.length) throw new Error(`Sheet "${name}" is missing columns: ${missing.map((c) => c.header).join(", ")}`);
  return dataRows.map(([, cells]) => {
    const row = {} as Record<string, string>;
    for (const c of columns) row[c.key] = clean(cells[colOf.get(c.header.toLowerCase())!] ?? "");
    return row as T;
  });
}
