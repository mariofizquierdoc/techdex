import type { ServiceStatus, ServiceType } from "@prisma/client";
import { db } from "../../src/lib/db";
import { assignItem, attachItem, changeStatus, createItem } from "../../src/lib/inventory";
import { SERVICE_STATUSES, SERVICE_STATUS_LABEL, SERVICE_TYPES } from "../../src/lib/labels";
import { createService, monthlyCents } from "../../src/lib/services";
import { itemSchema, personSchema, serviceSchema } from "../../src/lib/validation";
import { parseSpecs, yes, type ItemRow, type Review, type ServiceRow } from "./review";
import { clean, norm } from "./text";

/** Categories the importer uses, with their asset tag prefixes (same as the seed). */
export const IMPORT_CATEGORIES: Record<string, string> = {
  Laptop: "LT",
  Desktop: "DT",
  Monitor: "MN",
  "UPS / Regulator": "UP",
  Printer: "PR",
  Scanner: "SC",
  Phone: "PH",
  Tablet: "TB",
  Networking: "NW",
  "CCTV / Security": "CC",
  Biometric: "BI",
  Peripheral: "PE",
  Other: "OT",
};

const OWNERSHIP: Record<string, "OWNED" | "LEASED" | "OUTSOURCED"> = { OWNED: "OWNED", LEASED: "LEASED", OUTSOURCED: "OUTSOURCED" };

export class LoadError extends Error {
  constructor(public problems: string[]) {
    super(`${problems.length} problem(s) in the review workbook`);
  }
}

export type LoadOptions = { userEmail?: string; allowNonempty?: boolean; importedAt?: Date };

export type LoadSummary = {
  people: { created: number; updated: number };
  branches: number;
  departments: number;
  locations: number;
  vendors: number;
  items: number;
  itemsByCategory: Record<string, number>;
  itemsByStatus: Record<string, number>;
  attached: number;
  services: number;
  servicesByType: Record<string, number>;
  monthlyCents: number;
  skipped: number;
  merged: number;
  warnings: string[];
};

type Holder = { kind: "person"; email: string } | { kind: "department"; name: string } | { kind: "storage" };

function parseMatch(match: string): Holder | null | "invalid" {
  const m = clean(match);
  if (!m) return null;
  if (/^storage$/i.test(m)) return { kind: "storage" };
  const [, kind, value] = m.match(/^(person|department)\s*:\s*(.+)$/i) ?? [];
  if (!kind || !value) return "invalid";
  return kind.toLowerCase() === "person" ? { kind: "person", email: value.trim().toLowerCase() } : { kind: "department", name: value.trim() };
}

function serviceStatus(v: string): ServiceStatus | null {
  const s = norm(v || "Active");
  return SERVICE_STATUSES.find((st) => st === s.replace(/ /g, "_") || norm(SERVICE_STATUS_LABEL[st]) === s) ?? null;
}

const specsJson = (s: string) => {
  const o = parseSpecs(s);
  return Object.keys(o).length ? JSON.stringify(o) : "";
};

const itemForm = (i: ItemRow, ids: { categoryId: string; locationId?: string; contractId?: string }) => ({
  assetTag: "",
  serialNumber: i.serial,
  categoryId: ids.categoryId,
  brand: i.brand,
  model: i.model,
  description: i.description,
  specs: specsJson(i.specs),
  condition: i.condition,
  purchasePrice: "",
  purchasedAt: "",
  invoiceNumber: "",
  warrantyExpiresAt: "",
  locationId: ids.locationId ?? "",
  ownership: OWNERSHIP[norm(i.ownership || "Owned")] ?? "OWNED",
  contractId: ids.contractId ?? "",
});

const serviceForm = (s: ServiceRow, ids: Record<string, string | undefined>) => ({
  type: s.type,
  name: s.name,
  identifier: s.identifier,
  vendorId: ids.vendorId ?? "",
  parentId: ids.parentId ?? "",
  branchId: ids.branchId ?? "",
  paymentMethod: s.paymentMethod,
  details: specsJson(s.details),
  notes: s.notes,
  personId: ids.personId ?? "",
  departmentId: ids.departmentId ?? "",
  cost: s.cost,
  billingMonths: s.billingMonths,
  renewsAt: s.renewsAt,
  startedAt: ids.startedAt ?? "",
});

const zodMessage = (e: { issues: { path: (string | number)[]; message: string }[] }) =>
  e.issues.map((i) => `${i.path.join(".") || "row"}: ${i.message}`).join("; ");

/**
 * Loads a reviewed workbook. Everything is checked first; nothing is written unless the whole
 * workbook is valid. Writes go through the same domain functions as the app.
 */
export async function loadReview(review: Review, opts: LoadOptions = {}): Promise<LoadSummary> {
  const problems: string[] = [];
  const warnings: string[] = [];
  const at = opts.importedAt ?? new Date();
  const day = at.toISOString().slice(0, 10);

  // ----- Who is importing -----
  const user = opts.userEmail
    ? await db.user.findUnique({ where: { email: opts.userEmail.toLowerCase() } })
    : await db.user.findFirst({ where: { role: "ADMIN" }, orderBy: { createdAt: "asc" } });
  if (!user) problems.push(opts.userEmail ? `No user with email ${opts.userEmail}` : "No admin user in the database; create one first.");

  if (!opts.allowNonempty) {
    const [items, services] = await Promise.all([db.item.count(), db.service.count()]);
    if (items || services) {
      problems.push(`The database already has ${items} item(s) and ${services} service(s). Import into an empty database, or pass --allow-nonempty.`);
    }
  }

  // ----- People -----
  const people = new Map<string, Review["people"][number]>();
  for (const [i, p] of review.people.entries()) {
    const parsed = personSchema.safeParse({ name: p.name, email: p.email, jobTitle: p.jobTitle, departmentId: "", branchId: "" });
    if (!parsed.success) problems.push(`People row ${i + 2} (${p.name || p.email || "blank"}): ${zodMessage(parsed.error)}`);
    else if (people.has(parsed.data.email)) problems.push(`People: ${parsed.data.email} is listed twice`);
    else people.set(parsed.data.email, { ...p, email: parsed.data.email });
  }
  const dbPeopleEmails = new Set((await db.person.findMany({ select: { email: true } })).map((p) => p.email));

  // ----- Holders -----
  const holders = new Map<string, Holder | null>();
  for (const h of review.holders) {
    const m = parseMatch(h.match);
    if (m === "invalid") {
      problems.push(`Holders: "${h.holder}" has match "${h.match}"; use person:<email>, department:<name>, storage or leave it blank`);
      continue;
    }
    if (m?.kind === "person" && !people.has(m.email) && !dbPeopleEmails.has(m.email)) {
      problems.push(`Holders: "${h.holder}" points to ${m.email}, who is not in the People sheet`);
    }
    holders.set(norm(h.holder), m);
  }
  const holderOf = (text: string): Holder | null | undefined => (text ? holders.get(norm(text)) : { kind: "storage" });

  // ----- Items -----
  const byKey = new Map<string, ItemRow>();
  for (const i of review.items) {
    if (byKey.has(i.key)) problems.push(`Items: key ${i.key} is used twice`);
    byKey.set(i.key, i);
  }
  const skipped = review.items.filter((i) => yes(i.skip));
  const merged = review.items.filter((i) => !yes(i.skip) && i.mergeInto);
  const active = review.items.filter((i) => !yes(i.skip) && !i.mergeInto);
  const activeKeys = new Set(active.map((i) => i.key));
  const mergeNotes = new Map<string, string[]>();
  for (const m of merged) {
    if (!activeKeys.has(m.mergeInto)) problems.push(`Items ${m.key}: Merge into ${m.mergeInto}, which is not an item being imported`);
    else mergeNotes.set(m.mergeInto, [...(mergeNotes.get(m.mergeInto) ?? []), `Also listed in ${m.source}${m.notes ? ` (${m.notes})` : ""}`]);
  }

  const dbCategories = new Map((await db.category.findMany()).map((c) => [norm(c.name), c]));
  const activeServices = review.services.filter((s) => !yes(s.skip));
  const serviceNames = new Map<string, number>();
  for (const s of activeServices) serviceNames.set(norm(s.name), (serviceNames.get(norm(s.name)) ?? 0) + 1);
  const dbServiceNames = new Set((await db.service.findMany({ select: { name: true } })).map((s) => norm(s.name)));
  const contractRef = (name: string, where: string) => {
    const n = serviceNames.get(norm(name)) ?? 0;
    if (n === 0 && !dbServiceNames.has(norm(name))) problems.push(`${where}: contract "${name}" is not in the Services sheet`);
    if (n > 1) problems.push(`${where}: contract "${name}" matches ${n} services; make the names unique`);
  };

  const serials = new Map<string, string>();
  const dbSerials = new Set(
    (await db.item.findMany({ where: { serialNumber: { not: null } }, select: { serialNumber: true } })).map((i) => i.serialNumber!),
  );
  for (const i of active) {
    const where = `Items ${i.key}`;
    if (!IMPORT_CATEGORIES[i.category] && !dbCategories.has(norm(i.category))) problems.push(`${where}: unknown category "${i.category}"`);
    if (!i.branch) problems.push(`${where}: branch is empty`);
    if (i.ownership && !OWNERSHIP[norm(i.ownership)]) problems.push(`${where}: ownership "${i.ownership}" should be Owned, Leased or Outsourced`);
    if (i.contract) contractRef(i.contract, where);
    if (i.serial) {
      if (serials.has(i.serial)) problems.push(`${where}: serial ${i.serial} is also on ${serials.get(i.serial)}`);
      if (dbSerials.has(i.serial)) problems.push(`${where}: serial ${i.serial} is already in the database`);
      serials.set(i.serial, i.key);
    }
    const form = itemSchema.safeParse(itemForm(i, { categoryId: "x" }));
    if (!form.success) problems.push(`${where}: ${zodMessage(form.error)}`);

    if (yes(i.retired)) {
      if (i.attachTo) warnings.push(`${i.key} is retired, so it is not attached to ${i.attachTo}`);
      continue;
    }
    if (i.attachTo) {
      const parent = byKey.get(i.attachTo);
      if (!parent || !activeKeys.has(i.attachTo)) problems.push(`${where}: Attach to ${i.attachTo}, which is not an item being imported`);
      else if (parent.attachTo) problems.push(`${where}: ${i.attachTo} is itself attached to something; attach to the PC instead`);
      continue; // follows its parent
    }
    const h = holderOf(i.holder);
    if (h === undefined || h === null) problems.push(`${where}: holder "${i.holder}" has no match in the Holders sheet`);
  }

  // ----- Services -----
  for (const s of activeServices) {
    const where = `Services ${s.key} (${s.name})`;
    if (!SERVICE_TYPES.includes(s.type as ServiceType)) problems.push(`${where}: unknown type "${s.type}"`);
    if (!serviceStatus(s.status)) problems.push(`${where}: unknown status "${s.status}"`);
    if (s.contract) {
      contractRef(s.contract, where);
      const parent = activeServices.find((p) => norm(p.name) === norm(s.contract));
      if (parent?.contract) problems.push(`${where}: its contract "${s.contract}" is itself under a contract`);
    }
    const h = s.holder ? holderOf(s.holder) : null;
    if (h && h.kind === "storage") warnings.push(`${where}: holder "${s.holder}" means nobody; imported without a holder`);
    const form = serviceSchema.safeParse(serviceForm(s, {}));
    if (!form.success) problems.push(`${where}: ${zodMessage(form.error)}`);
  }

  if (problems.length) throw new LoadError(problems);
  const userId = user!.id;

  // ================= Writes =================

  // Branches
  const branchNames = new Set<string>();
  for (const p of people.values()) if (p.branch) branchNames.add(p.branch);
  for (const i of active) branchNames.add(i.branch);
  for (const s of activeServices) if (s.branch) branchNames.add(s.branch);
  const branches = new Map<string, string>();
  for (const name of branchNames) {
    const b = await db.branch.upsert({ where: { name }, update: {}, create: { name } });
    branches.set(norm(name), b.id);
  }

  // Categories
  const categories = new Map<string, string>();
  for (const name of new Set(active.map((i) => i.category))) {
    const existing = dbCategories.get(norm(name));
    if (existing) categories.set(norm(name), existing.id);
    else {
      const prefix = IMPORT_CATEGORIES[name];
      const byPrefix = await db.category.findUnique({ where: { prefix } });
      const c = byPrefix ?? (await db.category.create({ data: { name, prefix } }));
      categories.set(norm(name), c.id);
    }
  }

  // Departments
  const deptNames = new Set<string>();
  for (const p of people.values()) if (p.department) deptNames.add(p.department);
  for (const h of holders.values()) if (h?.kind === "department") deptNames.add(h.name);
  const departments = new Map<string, string>();
  for (const d of await db.department.findMany()) departments.set(norm(d.name), d.id);
  for (const name of deptNames) {
    if (!departments.has(norm(name))) departments.set(norm(name), (await db.department.create({ data: { name } })).id);
  }

  // Locations (one per branch + area mapping)
  const areaLocation = new Map<string, string>();
  for (const a of review.areas) if (a.location) areaLocation.set(`${norm(a.branch)}|${norm(a.area)}`, a.location);
  const locations = new Map<string, string>();
  const locationFor = async (branch: string, area: string) => {
    const name = areaLocation.get(`${norm(branch)}|${norm(area)}`);
    if (!name) return undefined;
    const k = `${norm(branch)}|${norm(name)}`;
    if (!locations.has(k)) {
      const branchId = branches.get(norm(branch))!;
      const l = await db.location.upsert({ where: { branchId_name: { branchId, name } }, update: {}, create: { branchId, name } });
      locations.set(k, l.id);
    }
    return locations.get(k);
  };

  // People
  const personIds = new Map<string, { id: string; jobTitle: string | null }>();
  let created = 0;
  let updated = 0;
  for (const p of people.values()) {
    const data = {
      name: p.name,
      jobTitle: p.jobTitle || null,
      departmentId: p.department ? departments.get(norm(p.department)) : null,
      branchId: p.branch ? branches.get(norm(p.branch)) : null,
    };
    const existing = await db.person.findUnique({ where: { email: p.email } });
    const row = existing
      ? await db.person.update({ where: { id: existing.id }, data })
      : await db.person.create({ data: { ...data, email: p.email } });
    if (existing) updated++;
    else created++;
    personIds.set(p.email, { id: row.id, jobTitle: row.jobTitle });
  }
  for (const p of await db.person.findMany()) if (!personIds.has(p.email)) personIds.set(p.email, { id: p.id, jobTitle: p.jobTitle });

  // Vendors
  const vendors = new Map<string, string>();
  for (const name of new Set(activeServices.map((s) => s.vendor).filter(Boolean))) {
    vendors.set(norm(name), (await db.vendor.upsert({ where: { name }, update: {}, create: { name } })).id);
  }

  // Services: contracts first, then their lines
  const serviceIds = new Map<string, string>();
  const servicesByType: Record<string, number> = {};
  let monthly = 0;
  const ordered = [...activeServices.filter((s) => !s.contract), ...activeServices.filter((s) => s.contract)];
  for (const s of ordered) {
    const h = s.holder ? holderOf(s.holder) : null;
    const holderIds =
      h?.kind === "person" ? { personId: personIds.get(h.email)?.id } : h?.kind === "department" ? { departmentId: departments.get(norm(h.name)) } : {};
    const notes = clean([s.notes, s.holder && !h ? `Person in charge (as written): ${s.holder}` : ""].filter(Boolean).join(" · "));
    const input = serviceSchema.parse({
      ...serviceForm(
        { ...s, notes },
        {
          vendorId: s.vendor ? vendors.get(norm(s.vendor)) : undefined,
          parentId: s.contract ? serviceIds.get(norm(s.contract)) : undefined,
          branchId: s.branch ? branches.get(norm(s.branch)) : undefined,
          startedAt: day,
          ...holderIds,
        },
      ),
    });
    const svc = await createService(input, userId, "IMPORTED", serviceStatus(s.status)!, `Imported from ${s.source}`);
    serviceIds.set(norm(s.name), svc.id);
    servicesByType[s.type] = (servicesByType[s.type] ?? 0) + 1;
    if (svc.status !== "CANCELLED") monthly += monthlyCents(svc) ?? 0;
  }
  for (const s of await db.service.findMany({ select: { id: true, name: true } })) {
    if (!serviceIds.has(norm(s.name))) serviceIds.set(norm(s.name), s.id);
  }

  // Items
  const itemIds = new Map<string, string>();
  const itemsByCategory: Record<string, number> = {};
  for (const i of active) {
    const locationId = await locationFor(i.branch, i.area);
    const input = itemSchema.parse(
      itemForm(i, {
        categoryId: categories.get(norm(i.category))!,
        locationId,
        contractId: i.contract ? serviceIds.get(norm(i.contract)) : undefined,
      }),
    );
    const notes = [`Imported from ${i.source}`, i.notes, ...(mergeNotes.get(i.key) ?? [])].filter(Boolean).join(". ");
    const item = await createItem(input, userId, { type: "IMPORTED", occurredAt: at, notes });
    itemIds.set(i.key, item.id);
    itemsByCategory[i.category] = (itemsByCategory[i.category] ?? 0) + 1;

    if (yes(i.retired)) {
      await changeStatus(item.id, { toStatus: "RETIRED", occurredAt: at, notes: i.condition || undefined }, userId);
      continue;
    }
    if (i.attachTo) continue;
    const h = holderOf(i.holder)!;
    if (h.kind === "person") {
      const p = personIds.get(h.email)!;
      await assignItem(item.id, { personId: p.id, jobTitle: p.jobTitle ?? undefined, locationId, occurredAt: at }, userId);
    } else if (h.kind === "department") {
      await assignItem(item.id, { departmentId: departments.get(norm(h.name))!, locationId, occurredAt: at }, userId);
    }
  }

  // Attachments, once every PC has its holder
  let attached = 0;
  for (const i of active) {
    if (!i.attachTo || yes(i.retired)) continue;
    const parentId = itemIds.get(i.attachTo)!;
    const parent = await db.item.findUniqueOrThrow({ where: { id: parentId } });
    if (parent.status === "RETIRED") {
      warnings.push(`${i.key} not attached: ${i.attachTo} is retired`);
      continue;
    }
    await attachItem(itemIds.get(i.key)!, { parentId, occurredAt: at }, userId);
    attached++;
  }

  const statusRows = await db.item.groupBy({ by: ["status"], where: { id: { in: [...itemIds.values()] } }, _count: true });
  return {
    people: { created, updated },
    branches: branches.size,
    departments: deptNames.size,
    locations: locations.size,
    vendors: vendors.size,
    items: itemIds.size,
    itemsByCategory,
    itemsByStatus: Object.fromEntries(statusRows.map((r) => [r.status, r._count])),
    attached,
    services: Object.values(servicesByType).reduce((n, v) => n + v, 0),
    servicesByType,
    monthlyCents: monthly,
    skipped: skipped.length,
    merged: merged.length,
    warnings,
  };
}
