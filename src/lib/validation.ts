import { z } from "zod";
import { ACTA_CONDITIONS, ITEM_STATUSES, OWNERSHIPS, ROLES, SERVICE_STATUSES, SERVICE_TYPES, WORK_MODES } from "./labels";
import { parseDateInput, toCents } from "./format";

/** Spanish messages for zod's built-in checks (lengths, types, enums, emails). */
z.setErrorMap((issue, ctx) => {
  switch (issue.code) {
    case z.ZodIssueCode.too_big:
      return { message: issue.type === "string" ? `Máximo ${issue.maximum} caracteres` : `Debe ser como máximo ${issue.maximum}` };
    case z.ZodIssueCode.too_small:
      return { message: issue.type === "string" ? `Mínimo ${issue.minimum} caracteres` : `Debe ser como mínimo ${issue.minimum}` };
    case z.ZodIssueCode.invalid_type:
      return { message: issue.received === "undefined" ? "Este campo es obligatorio" : "Valor no válido" };
    case z.ZodIssueCode.invalid_enum_value:
      return { message: "Elija una opción" };
    case z.ZodIssueCode.invalid_string:
      return { message: issue.validation === "email" ? "Ingrese un correo válido" : "Formato no válido" };
    default:
      return { message: ctx.defaultError === "Required" ? "Este campo es obligatorio" : "Valor no válido" };
  }
});

const REQUIRED = "Este campo es obligatorio";

// Form inputs arrive as strings; empty strings mean "not provided". The label documents the field.
const required = (_label: string, max = 200) => z.string({ required_error: REQUIRED }).trim().min(1, REQUIRED).max(max);

const optional = (max = 200) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ingrese una fecha válida");

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const requiredDate = (_label: string) =>
  z
    .string({ required_error: REQUIRED })
    .min(1, REQUIRED)
    .pipe(dateString)
    .transform(parseDateInput);

const optionalDate = z
  .string()
  .optional()
  .transform((v) => (v ? v : undefined))
  .pipe(dateString.optional())
  .transform((v) => (v ? parseDateInput(v) : undefined));

const money = z
  .string()
  .optional()
  .refine((v) => !v || /^\d+([.,]\d{1,2})?$/.test(v.trim()), "Ingrese un monto como 1299.99")
  .transform((v) => toCents(v));

export const MAX_SPECS = 30;

/** Specs / details arrive as a JSON object string from the key/value editor's hidden input. */
const specs = z
  .string()
  .optional()
  .transform((v, ctx) => {
    if (!v || !v.trim()) return undefined;
    try {
      return JSON.parse(v) as unknown;
    } catch {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Las especificaciones no son válidas" });
      return z.NEVER;
    }
  })
  .pipe(
    z
      .record(z.string().trim().min(1, "El nombre no puede estar vacío").max(100), z.string().trim().max(200))
      .refine((r) => Object.keys(r).length <= MAX_SPECS, `Máximo ${MAX_SPECS} especificaciones`)
      .optional(),
  )
  .transform((r) => {
    if (!r) return undefined;
    const entries = Object.entries(r).filter(([, v]) => v !== "");
    return entries.length ? Object.fromEntries(entries) : undefined;
  });

/** Billing period in months from a select; "0" or empty means one-off. */
const billingMonths = z
  .string()
  .optional()
  .transform((v) => (v ? Number(v) : undefined))
  .pipe(z.number().int().min(0).max(120).optional())
  .transform((v) => (v ? v : undefined));

const checkbox = z
  .string()
  .optional()
  .transform((v) => v === "on" || v === "true");

export const itemSchema = z.object({
  /** Empty means "generate from the category prefix". */
  assetTag: optional(50),
  serialNumber: optional(100),
  categoryId: required("Category"),
  brand: optional(100),
  model: optional(100),
  description: required("Description", 500),
  specs,
  condition: optional(1000),
  purchasePrice: money,
  purchasedAt: optionalDate,
  invoiceNumber: optional(100),
  warrantyExpiresAt: optionalDate,
  /** Initial location; only used when creating. Later moves go through events. */
  locationId: optional(),
  ownership: z.enum(OWNERSHIPS).default("OWNED"),
  /** Lease / outsourcing contract (a service); ignored for owned items. */
  contractId: optional(),
});
export type ItemInput = z.infer<typeof itemSchema>;

export const assignSchema = z
  .object({
    personId: optional(),
    departmentId: optional(),
    jobTitle: optional(100),
    locationId: optional(),
    occurredAt: requiredDate("Date"),
    notes: optional(1000),
  })
  .superRefine((v, ctx) => {
    if (!v.personId === !v.departmentId) {
      const message = v.personId ? "Elija una persona o un departamento, no ambos" : "Elija una persona o un departamento";
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: [v.personId ? "departmentId" : "personId"], message });
    }
  });
export type AssignInput = z.infer<typeof assignSchema>;

export const unassignSchema = z.object({
  toStatus: z.enum(["IN_STORAGE", "IN_REPAIR", "RETIRED"], { message: "Elija a dónde va el equipo" }),
  locationId: optional(),
  occurredAt: requiredDate("Date"),
  notes: optional(1000),
});
export type UnassignInput = z.infer<typeof unassignSchema>;

export const repairSchema = z.object({
  occurredAt: requiredDate("Date"),
  notes: required("Repair details", 1000),
  cost: money,
  condition: optional(1000),
});
export type RepairInput = z.infer<typeof repairSchema>;

export const moveSchema = z.object({
  locationId: required("Location"),
  occurredAt: requiredDate("Date"),
  notes: optional(1000),
});
export type MoveInput = z.infer<typeof moveSchema>;

export const statusSchema = z.object({
  toStatus: z.enum(ITEM_STATUSES, { message: "Elija un estado" }),
  occurredAt: requiredDate("Date"),
  notes: optional(1000),
});
export type StatusInput = z.infer<typeof statusSchema>;

export const attachSchema = z.object({
  parentId: required("Item"),
  occurredAt: requiredDate("Date"),
  notes: optional(1000),
});
export type AttachInput = z.infer<typeof attachSchema>;

export const detachSchema = z.object({
  occurredAt: requiredDate("Date"),
  notes: optional(1000),
});
export type DetachInput = z.infer<typeof detachSchema>;

export const noteSchema = z.object({
  occurredAt: requiredDate("Date"),
  notes: required("Note", 1000),
  setCondition: checkbox,
});
export type NoteInput = z.infer<typeof noteSchema>;

export const personSchema = z.object({
  name: required("Name", 100),
  jobTitle: optional(100),
  nationalId: optional(20).transform((v) => v?.toUpperCase()),
  departmentId: optional(),
  branchId: optional(),
  email: required("Email", 200).pipe(z.string().email("Ingrese un correo válido")).transform((v) => v.toLowerCase()),
});
export type PersonInput = z.infer<typeof personSchema>;

export const categorySchema = z.object({
  name: required("Name", 50),
  prefix: required("Prefix", 5)
    .transform((v) => v.toUpperCase())
    .pipe(z.string().regex(/^[A-Z][A-Z0-9]{1,4}$/, "2 a 5 letras o dígitos, empezando por una letra")),
});

export const locationSchema = z.object({
  name: required("Name", 100),
  branchId: required("Branch"),
});

// ---------- Services ----------

/** Person or department holding a service; both empty means nobody. */
const serviceHolder = {
  personId: optional(),
  departmentId: optional(),
};
const oneHolderAtMost = (v: { personId?: string; departmentId?: string }, ctx: z.RefinementCtx) => {
  if (v.personId && v.departmentId) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["departmentId"], message: "Elija una persona o un departamento, no ambos" });
  }
};

/** Descriptive fields, editable at any time. */
const serviceFields = {
  type: z.enum(SERVICE_TYPES, { message: "Elija un tipo" }),
  name: required("Name", 200),
  identifier: optional(200),
  vendorId: optional(),
  parentId: optional(),
  branchId: optional(),
  paymentMethod: optional(100),
  details: specs,
  notes: optional(2000),
};

export const serviceSchema = z
  .object({
    ...serviceFields,
    ...serviceHolder,
    cost: money,
    billingMonths,
    renewsAt: optionalDate,
    startedAt: optionalDate,
  })
  .superRefine(oneHolderAtMost);
export type ServiceInput = z.infer<typeof serviceSchema>;

export const serviceEditSchema = z.object(serviceFields);
export type ServiceEditInput = z.infer<typeof serviceEditSchema>;

export const serviceHolderSchema = z
  .object({ ...serviceHolder, occurredAt: requiredDate("Date"), notes: optional(1000) })
  .superRefine(oneHolderAtMost);
export type ServiceHolderInput = z.infer<typeof serviceHolderSchema>;

export const serviceCostSchema = z.object({
  cost: money,
  billingMonths,
  occurredAt: requiredDate("Date"),
  notes: optional(1000),
});
export type ServiceCostInput = z.infer<typeof serviceCostSchema>;

export const serviceRenewSchema = z.object({
  renewsAt: requiredDate("Next renewal"),
  occurredAt: requiredDate("Date"),
  notes: optional(1000),
});
export type ServiceRenewInput = z.infer<typeof serviceRenewSchema>;

export const serviceStatusSchema = z.object({
  toStatus: z.enum(SERVICE_STATUSES, { message: "Elija un estado" }),
  occurredAt: requiredDate("Date"),
  notes: optional(1000),
});
export type ServiceStatusInput = z.infer<typeof serviceStatusSchema>;

export const serviceNoteSchema = z.object({
  occurredAt: requiredDate("Date"),
  notes: required("Note", 1000),
});
export type ServiceNoteInput = z.infer<typeof serviceNoteSchema>;

/** Branches, departments, vendors: just a name. */
export const namedSchema = z.object({
  name: required("Name", 100),
});

const password = z.string().min(8, "La contraseña debe tener al menos 8 caracteres").max(200);

export const userSchema = z.object({
  name: required("Name", 100),
  email: required("Email", 200).pipe(z.string().email("Ingrese un correo válido")).transform((v) => v.toLowerCase()),
  jobTitle: optional(100),
  role: z.enum(ROLES),
  password,
});

export const passwordSchema = z.object({ password });

export const userJobTitleSchema = z.object({ jobTitle: optional(100) });

/** Placeholder written by the seed; actas can't be generated until it is replaced. */
export const COMPANY_PLACEHOLDER = "Nombre de la empresa";

export const companySchema = z.object({
  legalName: required("Legal name", 200).refine((v) => v !== COMPANY_PLACEHOLDER, "Ingrese la razón social de la empresa"),
  ruc: optional(13).pipe(z.string().regex(/^\d{13}$/, "El RUC tiene 13 dígitos").optional()),
  address: optional(300),
  city: optional(100),
  itContact: optional(200),
});
export type CompanyInput = z.infer<typeof companySchema>;

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

// ---------- Actas ----------

/** Max items on one acta: a PC with its linked monitors, UPS, etc. */
export const MAX_ACTA_ROWS = 20;

/** Per-item rows arrive as a JSON array in one hidden field, like the specs editor. */
const jsonRows = <T extends z.ZodTypeAny>(row: T) =>
  z
    .string({ required_error: REQUIRED })
    .transform((v, ctx) => {
      try {
        return JSON.parse(v) as unknown;
      } catch {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Filas no válidas" });
        return z.NEVER;
      }
    })
    .pipe(z.array(row).min(1, "Agregue al menos un equipo").max(MAX_ACTA_ROWS));

const rowText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || undefined);

export const deliveryActaSchema = z.object({
  issuedAt: requiredDate("Date"),
  workMode: z.enum(WORK_MODES, { message: "Elija una modalidad" }).optional().or(z.literal("").transform(() => undefined)),
  cargador: checkbox,
  maletin: checkbox,
  mouse: checkbox,
  soporte: checkbox,
  otherAccessories: optional(200),
  observations: optional(1000),
  rows: jsonRows(
    z.object({
      itemId: z.string().min(1),
      condition: z.enum(ACTA_CONDITIONS),
      accessories: rowText(200),
    }),
  ),
});
export type DeliveryActaInput = z.infer<typeof deliveryActaSchema>;

export const returnActaSchema = z.object({
  issuedAt: requiredDate("Date"),
  observations: optional(1000),
  rows: jsonRows(
    z.object({
      itemId: z.string().min(1),
      returned: z.boolean(),
      condition: z.enum(ACTA_CONDITIONS).optional(),
      notes: rowText(300),
    }),
  ),
});
export type ReturnActaInput = z.infer<typeof returnActaSchema>;

/** Turn FormData into a plain object; skips Next.js internal `$ACTION_*` keys. */
export function formToObject(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (key.startsWith("$ACTION")) continue;
    if (typeof value === "string") out[key] = value;
  }
  return out;
}
