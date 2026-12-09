/** Pure text helpers for the spreadsheet importer. No I/O, no database. */

export const clean = (s: unknown): string =>
  String(s ?? "")
    .replace(/\s+/g, " ")
    .trim();

/** Uppercase, no accents, single spaces: for comparing names and markers. */
export const norm = (s: unknown): string =>
  clean(s)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase();

export const titleCase = (s: string): string =>
  clean(s)
    .toLowerCase()
    .replace(/(^|[\s\-/(])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase());

// ---------- Credential guard ----------

/**
 * Anything that looks like a password, key or login. Matching cells are dropped and only counted;
 * their values never reach the review files, the report or the database.
 */
const CREDENTIAL =
  /clave|contrase|password|passw|pass\s*:|pwd|admin\s*:|usuario\s*:|user\s*:|wi-?fi\s*:|ssid\s*:|pto\s*servidor|\b[A-Z0-9]{5}(-[A-Z0-9]{5}){3,4}\b|:\/\/[^/\s]*:[^/\s]*@/i;

export const isCredentialLike = (s: string): boolean => CREDENTIAL.test(s);

/** IP addresses (and anything carrying one: DNS lines, UNC paths) are left out too. */
const ADDRESS = /\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b|^\\/;
export const hasAddress = (s: string): boolean => ADDRESS.test(s);

// ---------- Field parsers ----------

/** AnyDesk IDs are 9–10 digits; anything else in that column (hostnames, notes, keys) is not kept. */
export function anydeskId(s: string): string | null {
  const v = s.replace(/\s/g, "");
  return /^\d{8,11}$/.test(v) ? v : null;
}

/** A laptop's built-in screen written as a size: 14, "14", 15.5, 15,6. */
export function screenSize(s: string): string | null {
  const m = clean(s).match(/^"?(\d{2}(?:[.,]\d)?)"?$/);
  return m ? `${m[1].replace(",", ".")}"` : null;
}

const SERIAL_PATTERNS = [
  /S\s*\/\s*N\s*:?\s*([A-Z0-9][A-Z0-9-]{4,})/i, // S/N: SN00000000A
  /SERIE\s*:?\s*([A-Z0-9][A-Z0-9-]{4,})/i, // SERIE : 000000-001
  /#ABM-([A-Z0-9]{8,12})/i, // HP product strings: 8B34/AJ1Y8LT#ABM-5CD0000X0X
];

/** Pulls a serial number out of free text, or null. "SN" alone means "no serial". */
export function extractSerial(...texts: string[]): string | null {
  for (const t of texts) {
    for (const re of SERIAL_PATTERNS) {
      const m = clean(t).match(re);
      if (m) return m[1].toUpperCase();
    }
  }
  return null;
}

/** A bare serial cell (printers' column Q): one token, letters and digits, not a word like CONTRATO. */
export function bareSerial(s: string): string | null {
  const v = clean(s);
  return /^(?=.*\d)(?=.*[A-Z])[A-Z0-9]{6,20}$/i.test(v) ? v.toUpperCase() : null;
}

/** Excel stores dates as days since 1899-12-30. Accepts that serial or an ISO date string. */
export function excelDate(v: string): Date | null {
  const s = clean(v);
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const n = Math.floor(Number(s));
    if (n < 20000 || n > 80000) return null;
    const d = new Date(Date.UTC(1899, 11, 30) + n * 86_400_000);
    return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12);
  }
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12) : null;
}

export const isoDay = (d: Date | null): string =>
  d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : "";

/** "11.5" → 1150 cents; empty or invalid → null. */
export function cents(v: string): number | null {
  const s = clean(v).replace(/[$\s]/g, "").replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

// ---------- Brand / model ----------

const BRANDS: [RegExp, string][] = [
  [/^HP\b/, "HP"],
  [/^LENOVO\b/, "Lenovo"],
  [/^DELL/, "Dell"],
  [/^ACER\b/, "Acer"],
  [/^ASUS\b/, "Asus"],
  [/^TOSHIBA\b/, "Toshiba"],
  [/^SAMSUNG\b/, "Samsung"],
  [/^APPLE\b/, "Apple"],
  [/^LG\b/, "LG"],
  [/^BENQ\b/, "BenQ"],
  [/^AOC\b/, "AOC"],
  [/^COMPAQ\b/, "Compaq"],
  [/^KYOCERA\b/, "Kyocera"],
  [/^EPSON\b/, "Epson"],
  [/^CANON\b/, "Canon"],
  [/^D-?LINK\b/, "D-Link"],
  [/^MIKROTIK\b/, "MikroTik"],
  [/^TP-?LINK\b/, "TP-Link"],
  [/^HIKVISION\b/, "Hikvision"],
  [/^DAHUA\b/, "Dahua"],
  [/^BTICINO\b/, "BTicino"],
  [/^AMVIZ\b/, "Amviz"],
  [/^TRIPP[\s-]*(LITE|LIFE|LIPE)\b|^UPS TRILITE/, "Tripp Lite"],
  [/^FORZA\b/, "Forza"],
  [/^(UPS )?CDP\b/, "CDP"],
];

/** Motherboard makers or "EQUIPO ARMADO": a clone PC with no real brand. */
const CLONE = /^(GIGABYTE|GIGABIT|INTEL|BIOSTAR|ASROCK|MSI|EQUIPO ARMADO)\b/;

/**
 * Lenovo machine-type strings, in their many spellings: "MT_82YY_BU_idea_FM_V15 G4 ABP",
 * "MT 82YU BU idea FMV15 G4 AMN", "MT_82YY_V15 G4 ABP" → "V15 G4 ABP"; nothing left → "MT 82YY".
 */
function tidyLenovo(model: string): string {
  const m = model.replace(/_/g, " ").match(/^MT\s*([0-9A-Z]{4})\b\s*(.*)$/i);
  if (!m) return model;
  const rest = clean(
    m[2]
      .replace(/^BU\b\s*/i, "")
      .replace(/^(idea|think)\s+(?=FM)/i, "")
      .replace(/^FM\s*/i, ""),
  );
  return rest || `MT ${m[1].toUpperCase()}`;
}

export function splitBrandModel(raw: string): { brand: string | null; model: string | null; clone: boolean } {
  raw = raw.replace(/_/g, " ");
  const s = norm(raw).replace(/^LAPTOP\s+/, "");
  if (!s) return { brand: null, model: null, clone: false };
  if (CLONE.test(s)) return { brand: null, model: null, clone: true };
  for (const [re, brand] of BRANDS) {
    const m = s.match(re);
    if (m) {
      let model = clean(clean(raw).replace(/^laptop\s+/i, "").slice(m[0].length).replace(/^[\s\-_]+/, ""));
      if (brand === "Lenovo") model = tidyLenovo(model);
      return { brand, model: model || null, clone: false };
    }
  }
  return { brand: null, model: clean(raw) || null, clone: false };
}

// ---------- People ----------

const TITLES = /^(DR|DRA|ECO|ECON|ING|LCDO|LCDA|LIC|AB|ABG|SR|SRA|SRTA)\.?\s+/;

/** Name tokens for matching: no accents, no titles, no notes in parentheses. */
export function nameTokens(s: string): string[] {
  let v = norm(s)
    .replace(/\(.*?\)/g, " ")
    .replace(/[^A-Z\s]/g, " ");
  while (TITLES.test(v.trim())) v = v.trim().replace(TITLES, "");
  return v.split(/\s+/).filter(Boolean);
}

/**
 * True when every token of the spreadsheet name appears in the person's full name, in order:
 * "NIOSKA LAVAYEN" matches "Nioska Andrea Lavayen Torres".
 */
export function nameMatches(sheetName: string, fullName: string): boolean {
  const want = nameTokens(sheetName);
  const have = nameTokens(fullName);
  if (want.length < 2) return want.length === 1 && have.length === 1 && want[0] === have[0];
  let i = 0;
  for (const t of have) if (t === want[i]) i++;
  return i === want.length;
}

/** Holder text that means "nobody has it". */
export const STORAGE_HOLDER = /^(LIBRE|SIN USUARIO|SIN ASIGNAR|SIN ASIGANAR|BODEGA|DISPONIBLE|STOCK)\b/;

// ---------- Branches ----------

export const BRANCHES = ["Guayaquil", "Quito", "Cuenca", "Manta", "Machala"] as const;

/** Finds a branch name inside free text: "BASE CUENCA", "GYE", "SUCURSALES MANTA". */
export function branchIn(s: string): string | null {
  const v = norm(s);
  if (/\bGYE\b|GUAYAQUIL/.test(v)) return "Guayaquil";
  if (/\bUIO\b|QUITO/.test(v)) return "Quito";
  return BRANCHES.find((b) => v.includes(norm(b))) ?? null;
}
