import { z } from "zod";
import { ITEM_STATUSES, OWNERSHIPS, ROLES } from "./labels";
import { parseDateInput, toCents } from "./format";

// Form inputs arrive as strings; empty strings mean "not provided".
const required = (label: string, max = 200) =>
  z.string({ required_error: `${label} is required` }).trim().min(1, `${label} is required`).max(max);

const optional = (max = 200) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date");

const requiredDate = (label: string) =>
  z
    .string({ required_error: `${label} is required` })
    .min(1, `${label} is required`)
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
  .refine((v) => !v || /^\d+([.,]\d{1,2})?$/.test(v.trim()), "Enter an amount like 1299.99")
  .transform((v) => toCents(v));

export const MAX_SPECS = 30;

/** Specs arrive as a JSON object string from the specs editor's hidden input. */
const specs = z
  .string()
  .optional()
  .transform((v, ctx) => {
    if (!v || !v.trim()) return undefined;
    try {
      return JSON.parse(v) as unknown;
    } catch {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Specs are malformed" });
      return z.NEVER;
    }
  })
  .pipe(
    z
      .record(z.string().trim().min(1, "Spec names can't be empty").max(100), z.string().trim().max(200))
      .refine((r) => Object.keys(r).length <= MAX_SPECS, `At most ${MAX_SPECS} specs`)
      .optional(),
  )
  .transform((r) => {
    if (!r) return undefined;
    const entries = Object.entries(r).filter(([, v]) => v !== "");
    return entries.length ? Object.fromEntries(entries) : undefined;
  });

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
      const message = v.personId ? "Choose a person or a department, not both" : "Choose a person or a department";
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: [v.personId ? "departmentId" : "personId"], message });
    }
  });
export type AssignInput = z.infer<typeof assignSchema>;

export const unassignSchema = z.object({
  toStatus: z.enum(["IN_STORAGE", "IN_REPAIR", "RETIRED"], { message: "Choose where the item goes" }),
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
  toStatus: z.enum(ITEM_STATUSES, { message: "Choose a status" }),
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
  departmentId: optional(),
  branchId: optional(),
  email: required("Email", 200).pipe(z.string().email("Enter a valid email")).transform((v) => v.toLowerCase()),
});
export type PersonInput = z.infer<typeof personSchema>;

export const categorySchema = z.object({
  name: required("Name", 50),
  prefix: required("Prefix", 5)
    .transform((v) => v.toUpperCase())
    .pipe(z.string().regex(/^[A-Z][A-Z0-9]{1,4}$/, "2–5 letters or digits, starting with a letter")),
});

export const locationSchema = z.object({
  name: required("Name", 100),
  branchId: required("Branch"),
});

/** Branches, departments, vendors: just a name. */
export const namedSchema = z.object({
  name: required("Name", 100),
});

const password = z.string().min(8, "Password must be at least 8 characters").max(200);

export const userSchema = z.object({
  name: required("Name", 100),
  email: required("Email", 200).pipe(z.string().email("Enter a valid email")).transform((v) => v.toLowerCase()),
  role: z.enum(ROLES),
  password,
});

export const passwordSchema = z.object({ password });

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

/** Turn FormData into a plain object; skips Next.js internal `$ACTION_*` keys. */
export function formToObject(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (key.startsWith("$ACTION")) continue;
    if (typeof value === "string") out[key] = value;
  }
  return out;
}
