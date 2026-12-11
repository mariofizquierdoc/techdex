import type { ActaType, EventType, ItemStatus, Ownership, Role, ServiceEventType, ServiceStatus, ServiceType } from "@prisma/client";

export const ITEM_STATUSES = ["IN_USE", "IN_STORAGE", "IN_REPAIR", "RETIRED"] as const satisfies readonly ItemStatus[];
export const ROLES = ["ADMIN", "VIEWER"] as const satisfies readonly Role[];
export const OWNERSHIPS = ["OWNED", "LEASED", "OUTSOURCED"] as const satisfies readonly Ownership[];

export const SERVICE_TYPES = [
  "MOBILE_LINE",
  "LANDLINE",
  "PBX",
  "INTERNET",
  "LICENSE",
  "DOMAIN",
  "SSL",
  "HOSTING",
  "PRINTER_LEASE",
  "OTHER",
] as const satisfies readonly ServiceType[];

export const SERVICE_TYPE_LABEL: Record<ServiceType, string> = {
  MOBILE_LINE: "Línea móvil",
  LANDLINE: "Línea fija",
  PBX: "Contrato PBX",
  INTERNET: "Enlace de internet",
  LICENSE: "Licencia",
  DOMAIN: "Dominio",
  SSL: "Certificado SSL",
  HOSTING: "Hosting",
  PRINTER_LEASE: "Arriendo de impresoras",
  OTHER: "Otro",
};

export const SERVICE_STATUSES = ["ACTIVE", "TO_REPLACE", "TO_CANCEL", "CANCELLED"] as const satisfies readonly ServiceStatus[];

export const SERVICE_STATUS_LABEL: Record<ServiceStatus, string> = {
  ACTIVE: "Activo",
  TO_REPLACE: "Por reponer",
  TO_CANCEL: "Por dar de baja",
  CANCELLED: "Cancelado",
};

export const SERVICE_STATUS_CLASS: Record<ServiceStatus, string> = {
  ACTIVE: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  TO_REPLACE: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  TO_CANCEL: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300",
  CANCELLED: "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
};

export const SERVICE_EVENT_LABEL: Record<ServiceEventType, string> = {
  CREATED: "Creado",
  IMPORTED: "Importado",
  HOLDER_CHANGED: "Cambio de responsable",
  COST_CHANGED: "Cambio de precio",
  RENEWED: "Renovado",
  STATUS_CHANGED: "Cambio de estado",
  NOTE: "Nota",
};

/** Billing period choices: months per period (0 = one-off). */
export const BILLING_PERIODS: [number, string][] = [
  [1, "Mensual"],
  [3, "Trimestral"],
  [12, "Anual"],
  [24, "Cada 2 años"],
  [36, "Cada 3 años"],
  [48, "Cada 4 años"],
  [0, "Pago único"],
];

export function billingLabel(months: number | null | undefined): string {
  if (!months) return "Pago único";
  return BILLING_PERIODS.find(([m]) => m === months)?.[1] ?? `Cada ${months} meses`;
}

export const ROLE_LABEL: Record<Role, string> = {
  ADMIN: "Administrador",
  VIEWER: "Lector",
};

export const OWNERSHIP_LABEL: Record<Ownership, string> = {
  OWNED: "Propio",
  LEASED: "Arrendado",
  OUTSOURCED: "Tercerizado",
};

export const STATUS_LABEL: Record<ItemStatus, string> = {
  IN_USE: "En uso",
  IN_STORAGE: "En bodega",
  IN_REPAIR: "En reparación",
  RETIRED: "Dado de baja",
};

export const STATUS_CLASS: Record<ItemStatus, string> = {
  IN_USE: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  IN_STORAGE: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
  IN_REPAIR: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  RETIRED: "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
};

export const EVENT_LABEL: Record<EventType, string> = {
  PURCHASED: "Comprado",
  IMPORTED: "Importado",
  ASSIGNED: "Asignado",
  UNASSIGNED: "Devuelto",
  MOVED: "Movido",
  REPAIRED: "Reparado",
  STATUS_CHANGED: "Cambio de estado",
  NOTE: "Nota",
  ATTACHED: "Vinculado",
  DETACHED: "Desvinculado",
};

/** "Guayaquil › Caja planta baja" — locations are only unique within their branch. */
export function locationLabel(loc: { name: string; branch: { name: string } } | null | undefined): string | null {
  return loc ? `${loc.branch.name} › ${loc.name}` : null;
}

/** Include for a location with its branch, for use with locationLabel. */
export const locationWithBranch = { include: { branch: { select: { name: true } } } } as const;

export const ACTA_TYPE_LABEL: Record<ActaType, string> = {
  DELIVERY: "Entrega",
  RETURN: "Devolución",
};

/** Condition of an item on an acta. */
export const ACTA_CONDITIONS = ["NUEVO", "BUENO", "REGULAR", "MALO"] as const;
export type ActaCondition = (typeof ACTA_CONDITIONS)[number];
export const ACTA_CONDITION_LABEL: Record<ActaCondition, string> = {
  NUEVO: "Nuevo",
  BUENO: "Bueno",
  REGULAR: "Regular",
  MALO: "Malo",
};

export const WORK_MODES = ["PRESENCIAL", "TELETRABAJO", "HIBRIDA"] as const;
export type WorkMode = (typeof WORK_MODES)[number];
export const WORK_MODE_LABEL: Record<WorkMode, string> = {
  PRESENCIAL: "Presencial",
  TELETRABAJO: "Teletrabajo",
  HIBRIDA: "Híbrida",
};

/** Accessory checklist from the company's original acta format. */
export const ACTA_ACCESSORIES = ["cargador", "maletin", "mouse", "soporte"] as const;
export type ActaAccessory = (typeof ACTA_ACCESSORIES)[number];
export const ACTA_ACCESSORY_LABEL: Record<ActaAccessory, string> = {
  cargador: "Cargador",
  maletin: "Maletín",
  mouse: "Mouse",
  soporte: "Soporte",
};
