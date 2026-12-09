import { describe, expect, it, vi } from "vitest";
import { formatCents, formatDate } from "./format";
import { MAX_SPECS, assignSchema, itemSchema, personSchema, repairSchema } from "./validation";

// authz imports the Auth.js config; only the pure check is under test here.
vi.mock("@/auth", () => ({ auth: vi.fn() }));
const { assertAdmin, AuthzError } = await import("./authz");

describe("itemSchema", () => {
  it("parses form strings: empty optional fields become undefined, price becomes cents", () => {
    const r = itemSchema.parse({
      assetTag: " LT-1 ",
      categoryId: "c1",
      description: "Laptop",
      serialNumber: "",
      purchasePrice: "1299.5",
      purchasedAt: "2026-01-10",
    });
    expect(r.assetTag).toBe("LT-1");
    expect(r.serialNumber).toBeUndefined();
    expect(r.purchasePrice).toBe(129950);
    expect(r.purchasedAt?.getDate()).toBe(10);
  });

  it("treats a blank asset tag as 'generate one'", () => {
    expect(itemSchema.parse({ assetTag: " ", categoryId: "c1", description: "x" }).assetTag).toBeUndefined();
  });

  it("rejects missing required fields and bad values", () => {
    const r = itemSchema.safeParse({ assetTag: "", categoryId: "", description: "x", purchasePrice: "abc", purchasedAt: "10/01/2026" });
    expect(r.success).toBe(false);
    const errs = r.error!.flatten().fieldErrors;
    expect(Object.keys(errs).sort()).toEqual(["categoryId", "purchasePrice", "purchasedAt"]);
  });
});

describe("itemSchema specs", () => {
  const base = { assetTag: "LT-1", categoryId: "c1", description: "Laptop" };
  it("parses a JSON object and drops empty values", () => {
    const r = itemSchema.parse({ ...base, specs: JSON.stringify({ RAM: " 16 GB ", CPU: "" }) });
    expect(r.specs).toEqual({ RAM: "16 GB" });
  });
  it("treats empty input or an empty object as no specs", () => {
    expect(itemSchema.parse({ ...base, specs: "" }).specs).toBeUndefined();
    expect(itemSchema.parse({ ...base, specs: "{}" }).specs).toBeUndefined();
  });
  it("rejects malformed JSON, non-string values and too many keys", () => {
    expect(itemSchema.safeParse({ ...base, specs: "{nope" }).success).toBe(false);
    expect(itemSchema.safeParse({ ...base, specs: JSON.stringify({ RAM: 16 }) }).success).toBe(false);
    const many = Object.fromEntries(Array.from({ length: MAX_SPECS + 1 }, (_, i) => [`k${i}`, "v"]));
    expect(itemSchema.safeParse({ ...base, specs: JSON.stringify(many) }).success).toBe(false);
  });
});

describe("repairSchema", () => {
  it("parses cost into cents and leaves it out when empty", () => {
    const common = { occurredAt: "2026-03-01", notes: "Screen" };
    expect(repairSchema.parse({ ...common, cost: "149.5" }).cost).toBe(14950);
    expect(repairSchema.parse({ ...common, cost: "" }).cost).toBeUndefined();
    expect(repairSchema.safeParse({ ...common, cost: "lots" }).success).toBe(false);
  });
});

describe("assignSchema / personSchema", () => {
  it("requires a date and exactly one of person or department", () => {
    expect(assignSchema.safeParse({ personId: "p1", occurredAt: "" }).success).toBe(false);
    expect(assignSchema.safeParse({ occurredAt: "2026-01-01" }).success).toBe(false);
    expect(assignSchema.safeParse({ personId: "p1", departmentId: "d1", occurredAt: "2026-01-01" }).success).toBe(false);
    expect(assignSchema.safeParse({ departmentId: "d1", occurredAt: "2026-01-01" }).success).toBe(true);
  });
  it("lower-cases emails and rejects invalid ones", () => {
    expect(personSchema.parse({ name: "Ana", email: "Ana@X.com" }).email).toBe("ana@x.com");
    expect(personSchema.safeParse({ name: "Ana", email: "nope" }).success).toBe(false);
  });
});

describe("assertAdmin", () => {
  it("allows admins and rejects viewers and anonymous users", () => {
    expect(() => assertAdmin({ role: "ADMIN" })).not.toThrow();
    expect(() => assertAdmin({ role: "VIEWER" })).toThrow(AuthzError);
    expect(() => assertAdmin(null)).toThrow(AuthzError);
  });
});

describe("Spanish messages and formats", () => {
  it("reports validation errors in Spanish", () => {
    const missing = personSchema.safeParse({ name: "", email: "x@y.com" });
    expect(missing.success || missing.error.flatten().fieldErrors.name).toEqual(["Este campo es obligatorio"]);
    const long = personSchema.safeParse({ name: "a".repeat(101), email: "x@y.com" });
    expect(long.success || long.error.flatten().fieldErrors.name).toEqual(["Máximo 100 caracteres"]);
    const email = personSchema.safeParse({ name: "Ana", email: "nope" });
    expect(email.success || email.error.flatten().fieldErrors.email).toEqual(["Ingrese un correo válido"]);
  });
  it("formats dates in Spanish and money as $1,234.56", () => {
    expect(formatDate(new Date(2026, 11, 9, 12))).toBe("9 dic 2026");
    expect(formatCents(123456)).toBe("$1,234.56");
    expect(formatDate(null)).toBe("—");
  });
});
