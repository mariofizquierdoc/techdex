import type { ServiceRow } from "./review";
import { specsString } from "./review";
import { blankService, type ParseStats } from "./parse-inventory";
import { branchIn, cents, clean, hasAddress, isCredentialLike, norm, titleCase } from "./text";
import type { Sheet } from "./xlsx";

/**
 * Parses "Lineas, planes y convencional.xlsx":
 * - CONVENCIONAL: PBX contracts per carrier, and CNT numbers as landlines under a CNT PBX contract;
 * - PLANES: mobile lines per carrier with the person in charge, monthly price and a flag
 *   (REPONER, DAR DE BAJA, E-SIM).
 * Only columns A–E are read, through the same credential guard as the inventory.
 */

const VENDOR: Record<string, string> = { CONECEL: "Claro", CLARO: "Claro", MOVISTAR: "Movistar", OTECEL: "Movistar", CNT: "CNT" };

const money = (v: string) => {
  const c = cents(v);
  return c != null ? (c / 100).toFixed(2) : "";
};

function cellsOf(row: Record<string, string>, stats: ParseStats) {
  const get = (col: "A" | "B" | "C" | "D" | "E") => {
    const v = clean(row[col]);
    if (v && isCredentialLike(v)) {
      stats.dropped++;
      return "";
    }
    if (v && hasAddress(v)) {
      stats.addresses = (stats.addresses ?? 0) + 1;
      return "";
    }
    return v;
  };
  return { A: get("A"), B: get("B"), C: get("C"), D: get("D"), E: get("E") };
}

export function parseLines(sheets: Sheet[], file = "Lineas, planes y convencional.xlsx"): { services: ServiceRow[]; stats: ParseStats } {
  const stats: ParseStats = { dropped: 0, sections: {}, warnings: [] };
  const services: ServiceRow[] = [];
  const find = (name: string) => sheets.find((s) => norm(s.name) === name);
  const conv = find("CONVENCIONAL");
  const plans = find("PLANES");
  if (!conv || !plans) throw new Error(`${file}: se esperaban las hojas CONVENCIONAL y PLANES; se encontraron ${sheets.map((s) => s.name).join(", ")}`);

  // ----- CONVENCIONAL -----
  let vendor = "";
  let pbx: ServiceRow | null = null;
  let cntContract: ServiceRow | null = null;
  const flush = () => {
    if (pbx) {
      pbx.name = clean(`PBX ${pbx.vendor} ${pbx.branch} ${pbx.identifier}`);
      services.push(pbx);
      stats.sections["Contratos PBX"] = (stats.sections["Contratos PBX"] ?? 0) + 1;
    }
    pbx = null;
  };
  for (const [n, raw] of [...conv.rows.entries()].sort((a, b) => a[0] - b[0])) {
    const c = cellsOf(raw, stats);
    const A = norm(c.A);
    const source = `${file} CONVENCIONAL fila ${n}`;
    if (VENDOR[A] && !c.B) {
      flush();
      vendor = VENDOR[A];
      continue;
    }
    if (A === "PBX CONVENCIONAL") {
      flush();
      pbx = { ...blankService(`LIN-C${n}`, source), type: "PBX", vendor, billingMonths: "1" };
      continue;
    }
    if (pbx && A === "CONTRATO") pbx.identifier = c.B;
    else if (pbx && A === "VALOR") pbx.cost = money(c.B);
    else if (pbx && A === "CONVENCIONAL") {
      pbx.branch = branchIn(c.C) ?? "";
      pbx.details = specsString({ Número: c.B });
    } else if (vendor === "CNT" && /^\d{6,}$/.test(c.A)) {
      flush();
      const branch = branchIn(c.B) ?? "";
      if (!cntContract) {
        cntContract = { ...blankService("LIN-CNT", `${file} CONVENCIONAL (bloque CNT)`), type: "PBX", name: `PBX CNT ${branch}`.trim(), vendor, branch };
        services.push(cntContract);
      }
      services.push({
        ...blankService(`LIN-C${n}`, source),
        type: "LANDLINE",
        name: `CNT ${c.A}`,
        identifier: c.A,
        vendor,
        contract: cntContract.name,
        branch,
        cost: money(c.C),
        billingMonths: "1",
        details: c.B ? specsString({ Detalle: c.B }) : "",
      });
      stats.sections["Líneas CNT"] = (stats.sections["Líneas CNT"] ?? 0) + 1;
    } else if (pbx && c.E) {
      pbx.notes = clean(`${pbx.notes} ${c.E}`);
    }
  }
  flush();

  // ----- PLANES -----
  vendor = "";
  for (const [n, raw] of [...plans.rows.entries()].sort((a, b) => a[0] - b[0])) {
    const c = cellsOf(raw, stats);
    const A = norm(c.A);
    if (VENDOR[A] && !c.B) {
      vendor = VENDOR[A];
      continue;
    }
    const number = c.A.replace(/\D/g, "");
    if (!/^\d{8,10}$/.test(number)) continue; // headers and totals
    const flag = norm(c.E);
    const detail = c.B;
    services.push({
      ...blankService(`LIN-P${n}`, `${file} PLANES fila ${n}`),
      type: "MOBILE_LINE",
      name: titleCase(detail) || number,
      identifier: number.length === 9 ? `0${number}` : number,
      vendor,
      branch: branchIn(detail) ?? "",
      holder: c.C,
      cost: money(c.D),
      billingMonths: "1",
      status: flag.includes("REPONER") ? "Por reponer" : flag.includes("DAR DE BAJA") ? "Por dar de baja" : "Activo",
      details: flag.includes("SIM") ? specsString({ SIM: "eSIM" }) : "",
      notes: flag && !/REPONER|DAR DE BAJA|E-?SIM/.test(flag) ? c.E : "",
    });
    stats.sections["Líneas móviles"] = (stats.sections["Líneas móviles"] ?? 0) + 1;
  }
  return { services, stats };
}
