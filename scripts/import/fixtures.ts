import type { Sheet, SheetRows } from "./xlsx";

/**
 * Synthetic spreadsheets shaped like the real ones. Every name, number and value here is invented;
 * the real files never go into the repository.
 */
export const FAKE_SECRET = "Zq9-fake-Secret";

export function inventoryRows(): SheetRows {
  const rows: [number, Record<string, string>][] = [
    [1, { A: "item", B: "DEPART", D: "USUARIO", E: "IP", K: "ANYDESK", Q: "MARCA", R: "PROCESADOR", S: "MEMORIA", T: "MAINBOARD", U: "DISCO", V: "MONITOR", W: "UPS O REG", X: "CD & DVD" }],
    // Guayaquil
    [2, { A: "1", B: "CONTABILIDAD", C: "DESKTOP", D: "PEDRO PRUEBA", E: "10.9.9.9", F: "office-key", K: "123456789", M: "WIN-KEY", Q: "HP N21 EliteDesk 800 G2 DM", R: "CORE I5", S: "8 GB", T: "INTEL", U: "SSD 250", V: "LG 17", W: "TRIPP-LIFE", X: "DVD" }],
    [3, { A: "2", B: "VENTAS", C: "LAPTOP", D: "LUCIA EJEMPLO", K: "987654321", Q: "LENOVO MT_82YY_BU_idea_FM_V15 G4 ABP", R: "RYZEN 7", S: "16 GB", T: "LNVNB161216", U: "M2 1TB", V: "15.5" }],
    [4, { A: "3", B: "CAJA", C: "DESKTOP", D: "LIBRE", K: `clave: ${FAKE_SECRET}`, Q: "GIGABYTE", R: "CORE i3", S: "4 GB", T: "H81M", U: "500", V: "DELL1908FP+DELL2007FP", W: "CDP DAÑADO" }],
    [5, { A: "4", B: "VENTAS", C: "LAPTOP", D: "LUCIA EJEMPLO", K: "987654321", Q: "LENOVO MT_82YY_BU_idea_FM_V15 G4 ABP", R: "RYZEN 7" }],
    // Branch blocks
    [6, { B: "QUITO", K: "srv.example" }],
    [7, { A: "1", B: "ROUTER", D: "MIKROTIK", K: "admin", Q: "192.0.2.10:8080" }],
    [8, { A: "2", B: "IP PUBLICA TVCABLE", D: "TVCABLE", K: "P.ENLACE: 192.0.2.1/29", R: "dns2: 192.0.2.53" }],
    [9, { A: "3", B: "ROUTER WIFI", C: `Clave:${FAKE_SECRET}`, D: `clave: ${FAKE_SECRET}` }],
    [10, { B: "MANTA" }],
    [11, { A: "1", B: "IMPRESORA KYOCERA", D: "IMPRESORA ANA", K: `clave:admin: ${FAKE_SECRET}` }],
    [12, { B: "MACHALA" }],
    [13, { A: "1", B: "SUCURSALES MACHALA", C: "187", D: "ANA PRUEBA", K: "MACHALA" }],
    [14, { A: "2", B: "GERENCIA CUENCA", C: "LAPTOP", D: "CARLA CUENCA", K: "1112223334", Q: "HP 15-F4DHR", R: "CORE i7", V: "14" }],
    // Printers
    [15, { B: "IMPRESORAS CONTRATO Y FUERA" }],
    [16, { A: "1", B: "IMPRESORA", C: "14", D: "EPSON WORKFORCE WF-C5891", K: "GERENCIA", Q: "XCRC000001" }],
    [17, { A: "2", B: "IMPRESORA CONTRATO 2024", D: "KYOCERA MA 5500", K: "QUITO", L: "x", Q: "CONTRATO" }],
    [18, { A: "3", B: "IMPRESORA CONTRATO 2022", C: "DAÑADA", D: "KYOCERA P3155", K: "DAÑADA" }],
    // Scanners
    [19, { B: "ESCANER" }],
    [20, { B: "EQUIPO", C: "MANTENIMIENTO" }],
    [21, { A: "1", B: "CANON C240", C: "46235", D: "PEDRO PRUEBA", K: "GYE" }],
    // Licences
    [22, { A: "1", B: "Licencia", C: "Detalle", E: "Proveedor", K: "Fecha Renovacion", L: "Valor", M: "Forma de pago", N: "credito", O: "observaciones" }],
    [23, { A: "2", B: "SSL - certificado web", C: "PAGINA WEB", E: "ACME SSL", K: "46681", L: "245.86", M: "TC-ONLINE", N: "NO", O: "se pago por 4 años" }],
    [24, { A: "3", B: "DOMINIO example.ec", C: "PAGINA WEB", E: "NIC", K: "46668", L: "35" }],
    [25, { A: "4", B: "Firewall", C: "Appliance", E: "SECURECO", K: "45626", L: "760", O: "YA NO SE CONTRATA" }],
    // Retired
    [26, { A: "EQUIPOS QUE SE DIERON DE BAJA" }],
    [27, { A: "1", B: "CONVENIOS", C: "DESKTOP", D: "EX EMPLEADO", K: "555666777", Q: "HP COMPAQ dx2400", R: "P.DUAL", V: "LG-E1942", W: "TRIPP-LIFE" }],
    // Damaged printers
    [28, { B: "IMPRESORAS  DAÑADAS" }],
    [29, { A: "1", B: "IMPRESORA-CAJA 02", C: "KYOCERA 4020", D: "10.0.0.1" }],
    // Misc
    [30, { B: "EQUIPOS VARIOS" }],
    [31, { A: "1", B: "SWICH HP", C: "HP 1410-24", D: "S/N: SN0000001A" }],
    [32, { A: "2", B: "3 DETECTOR DE MOVIMIENTO", C: "SN", D: "SN" }],
  ];
  return new Map(rows);
}

export function lineSheets(): Sheet[] {
  const conv: [number, Record<string, string>][] = [
    [1, { A: "CONECEL" }],
    [2, { A: "PBX CONVENCIONAL" }],
    [3, { A: "CONTRATO", B: "000111" }],
    [4, { A: "VALOR", B: "90.79" }],
    [5, { A: "CONVENCIONAL", B: "020000000", C: "QUITO" }],
    [8, { A: "CNT" }],
    [9, { A: "Numero", B: "Detalle", C: "Valor de plan" }],
    [10, { A: "40000001", B: "PBX Guayaquil", C: "14.63" }],
    [11, { A: "40000002", B: "PBX Guayaquil", C: "281.91000000000003" }],
    [12, { A: "Total", C: "296.54" }],
  ];
  const plans: [number, Record<string, string>][] = [
    [1, { A: "CONECEL" }],
    [2, { A: "Numero", B: "Detalle", C: "Persona a cargo", D: "Valor de plan" }],
    [3, { A: "0990000001", B: "BASE CUENCA", C: "Carla Cuenca", D: "11.5", E: "REPONER" }],
    [4, { A: "0990000002", B: "Tablet auditoria", C: "AUDITORES", D: "17.25", E: "E-SIM" }],
    [5, { A: "Total", D: "28.75" }],
    [8, { A: "MOVISTAR" }],
    [9, { A: "0990000003", B: "Base cobranza", C: "Pedro Prueba", D: "28.75", E: "DAR DE BAJA" }],
  ];
  return [
    { name: "CONVENCIONAL", rows: new Map(conv) },
    { name: "PLANES ", rows: new Map(plans) },
  ];
}
