import { Prisma, type ActaType, type Ownership } from "@prisma/client";
import { db } from "./db";
import { DomainError } from "./inventory";
import type { ActaAccessory, ActaCondition, WorkMode } from "./labels";
import { deleteStoredFile, saveFile, sniffType } from "./storage";
import { COMPANY_PLACEHOLDER, type DeliveryActaInput, type ReturnActaInput } from "./validation";

type Tx = Prisma.TransactionClient;

/** Largest signed scan accepted. */
export const MAX_SIGNED_BYTES = 10 * 1024 * 1024;
/** Largest letterhead image accepted. */
export const MAX_LETTERHEAD_BYTES = 5 * 1024 * 1024;

const PREFIX: Record<ActaType, string> = { DELIVERY: "EQ", RETURN: "DV" };

// ---------- Snapshot: everything printed on an acta, frozen when it is generated ----------

export type ActaCompany = { legalName: string; ruc?: string; address?: string; itContact?: string };
export type ActaPerson = { name: string; nationalId?: string; jobTitle?: string; department?: string; branch?: string };
export type ActaSigner = { name: string; jobTitle?: string };
export type ActaItemInfo = {
  itemId: string;
  assetTag: string;
  category: string;
  brand?: string;
  model?: string;
  serialNumber?: string;
  description: string;
  ownership: Ownership;
};

type SnapshotBase = {
  version: 1;
  number: string;
  /** ISO date printed on the acta. */
  issuedAt: string;
  /** City where it is signed. */
  place?: string;
  company: ActaCompany;
  person: ActaPerson;
  /** The admin who generated it: delivers (entrega) or receives (devolución) on behalf of the company. */
  signer: ActaSigner;
  observations?: string;
};

export type DeliverySnapshot = SnapshotBase & {
  type: "DELIVERY";
  workMode?: WorkMode;
  accessories: Record<ActaAccessory, boolean>;
  otherAccessories?: string;
  rows: (ActaItemInfo & { condition: ActaCondition; accessories?: string })[];
};

export type ReturnSnapshot = SnapshotBase & {
  type: "RETURN";
  /** The delivery acta this return closes, if one was generated. */
  delivery?: { number: string; issuedAt: string };
  rows: (ActaItemInfo & { returned: boolean; condition?: ActaCondition; notes?: string })[];
};

export type ActaSnapshot = DeliverySnapshot | ReturnSnapshot;

// ---------- Helpers ----------

const UNITS = [
  "",
  "uno",
  "dos",
  "tres",
  "cuatro",
  "cinco",
  "seis",
  "siete",
  "ocho",
  "nueve",
  "diez",
  "once",
  "doce",
  "trece",
  "catorce",
  "quince",
  "dieciséis",
  "diecisiete",
  "dieciocho",
  "diecinueve",
  "veinte",
  "veintiuno",
  "veintidós",
  "veintitrés",
  "veinticuatro",
  "veinticinco",
  "veintiséis",
  "veintisiete",
  "veintiocho",
  "veintinueve",
  "treinta",
  "treinta y uno",
];

/** Day of the month in words, apocopated before "días": 21 → "veintiún", 31 → "treinta y un". */
export function spanishDayWords(day: number): string {
  if (!Number.isInteger(day) || day < 1 || day > 31) throw new RangeError(`Día no válido: ${day}`);
  const words = UNITS[day];
  if (words === "uno" || words.endsWith(" y uno")) return words.replace(/uno$/, "un");
  return words.replace(/uno$/, "ún");
}

/** "a los veinticinco días" / "al primer día", as in the company's acta format. */
export function dayPhrase(day: number): string {
  return day === 1 ? "al primer día" : `a los ${spanishDayWords(day)} días`;
}

/** "Acta-entrega-EQ-2026-0001-Maria-Fernanda-Chipantaxi.pdf": ASCII only, safe in any download header. */
export function actaFileName(acta: { type: ActaType; number: string; personName: string }, suffix = ""): string {
  const slug = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^A-Za-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  const kind = acta.type === "DELIVERY" ? "entrega" : "devolucion";
  return `Acta-${kind}-${acta.number}-${slug(acta.personName) || "colaborador"}${suffix}`;
}

const opt = (v: string | null | undefined) => (v ? v : undefined);

async function nextNumber(tx: Tx, type: ActaType, issuedAt: Date): Promise<string> {
  const year = issuedAt.getFullYear();
  const { value } = await tx.counter.upsert({
    where: { key: `acta:${PREFIX[type]}:${year}` },
    create: { key: `acta:${PREFIX[type]}:${year}`, value: 1 },
    update: { value: { increment: 1 } },
  });
  return `${PREFIX[type]}-${year}-${String(value).padStart(4, "0")}`;
}

/** Company data for the acta; refuses while it is still the seed placeholder. */
async function companyOrThrow(tx: Tx): Promise<ActaCompany> {
  const c = await tx.companySettings.findUnique({ where: { id: 1 } });
  if (!c || !c.legalName.trim() || c.legalName === COMPANY_PLACEHOLDER) {
    throw new DomainError("Complete los datos de la empresa en Configuración › Empresa antes de generar actas");
  }
  return { legalName: c.legalName, ruc: opt(c.ruc), address: opt(c.address), itContact: opt(c.itContact) };
}

async function signerOrThrow(tx: Tx, userId: string): Promise<ActaSigner> {
  const u = await tx.user.findUnique({ where: { id: userId } });
  if (!u) throw new DomainError("Usuario no encontrado");
  return { name: u.name, jobTitle: opt(u.jobTitle) };
}

const itemInclude = { category: true } satisfies Prisma.ItemInclude;
type ItemWithCategory = Prisma.ItemGetPayload<{ include: typeof itemInclude }>;

function itemInfo(i: ItemWithCategory): ActaItemInfo {
  return {
    itemId: i.id,
    assetTag: i.assetTag,
    category: i.category.name,
    brand: opt(i.brand),
    model: opt(i.model),
    serialNumber: opt(i.serialNumber),
    description: i.description,
    ownership: i.ownership,
  };
}

const assignmentInclude = {
  item: { include: itemInclude },
  person: { include: { department: true, branch: true } },
  location: { include: { branch: true } },
} satisfies Prisma.AssignmentInclude;
type AssignmentFull = Prisma.AssignmentGetPayload<{ include: typeof assignmentInclude }>;

async function assignmentOrThrow(tx: Tx, assignmentId: string): Promise<AssignmentFull & { personId: string }> {
  const a = await tx.assignment.findUnique({ where: { id: assignmentId }, include: assignmentInclude });
  if (!a) throw new DomainError("Asignación no encontrada");
  if (!a.personId || !a.person) throw new DomainError("Las actas solo se generan para equipos asignados a una persona");
  if (a.item.attachedToId) {
    const parent = await tx.item.findUnique({ where: { id: a.item.attachedToId }, select: { assetTag: true } });
    throw new DomainError(`Este equipo está vinculado a ${parent?.assetTag ?? "otro equipo"}; su acta es la del equipo principal`);
  }
  return a as AssignmentFull & { personId: string };
}

function personInfo(a: AssignmentFull): ActaPerson {
  const p = a.person!;
  return {
    name: p.name,
    nationalId: opt(p.nationalId),
    // The job title at hand-over, as recorded on the assignment.
    jobTitle: opt(a.jobTitle ?? p.jobTitle),
    department: opt(p.department?.name),
    branch: opt(p.branch?.name),
  };
}

async function placeFor(tx: Tx, a: AssignmentFull): Promise<string | undefined> {
  const company = await tx.companySettings.findUnique({ where: { id: 1 }, select: { city: true } });
  return opt(a.location?.branch.name ?? a.person?.branch?.name ?? company?.city);
}

/**
 * Items that go on a delivery acta: the main item, then the items linked to it that the same person holds now
 * (they follow the main item when it is assigned).
 */
async function deliveryItems(tx: Tx, a: AssignmentFull): Promise<ItemWithCategory[]> {
  const children = await tx.item.findMany({
    where: { attachedToId: a.itemId, assignments: { some: { personId: a.personId, endedAt: null } } },
    include: itemInclude,
    orderBy: { assetTag: "asc" },
  });
  return [a.item, ...children];
}

/** Rows must be a subset of the allowed items, include the main item, and appear once each. */
function checkRows(rows: { itemId: string }[], allowed: ItemWithCategory[] | ActaItemInfo[], mainId: string) {
  const ids = new Set(allowed.map((i) => ("itemId" in i ? i.itemId : i.id)));
  const seen = new Set<string>();
  for (const r of rows) {
    if (!ids.has(r.itemId)) throw new DomainError("Uno de los equipos no pertenece a esta asignación");
    if (seen.has(r.itemId)) throw new DomainError("Un equipo aparece dos veces");
    seen.add(r.itemId);
  }
  if (!seen.has(mainId)) throw new DomainError("El acta debe incluir el equipo principal");
}

async function writeActa(
  tx: Tx,
  existing: { id: string } | null,
  base: { type: ActaType; assignmentId: string; personId: string; issuedAt: Date; userId: string; mainItemId: string },
  snapshot: ActaSnapshot,
) {
  const items = snapshot.rows.map((r, position) => ({ itemId: r.itemId, position }));
  const data = snapshot as unknown as Prisma.InputJsonValue;
  const label = base.type === "DELIVERY" ? "Acta de entrega" : "Acta de devolución";
  const acta = existing
    ? await tx.acta.update({
        where: { id: existing.id },
        data: { data, issuedAt: base.issuedAt, items: { deleteMany: {}, create: items } },
      })
    : await tx.acta.create({
        data: {
          type: base.type,
          number: snapshot.number,
          assignmentId: base.assignmentId,
          personId: base.personId,
          data,
          issuedAt: base.issuedAt,
          createdById: base.userId,
          items: { create: items },
        },
      });
  await tx.itemEvent.create({
    data: {
      itemId: base.mainItemId,
      type: "NOTE",
      occurredAt: new Date(),
      notes: `${label} ${acta.number} ${existing ? "regenerada" : "generada"}`,
      createdById: base.userId,
    },
  });
  return acta;
}

function assertUnsigned(existing: { signedPath: string | null } | null) {
  if (existing?.signedPath) {
    throw new DomainError("El acta ya tiene una copia firmada; quítela antes de regenerarla");
  }
}

// ---------- Delivery ----------

/** What the generation dialog starts from. */
export async function deliveryDefaults(assignmentId: string) {
  return db.$transaction(async (tx) => {
    const a = await assignmentOrThrow(tx, assignmentId);
    const items = await deliveryItems(tx, a);
    const existing = await tx.acta.findUnique({ where: { assignmentId_type: { assignmentId, type: "DELIVERY" } } });
    return {
      person: personInfo(a),
      startedAt: a.startedAt,
      items: items.map((i) => ({ ...itemInfo(i), purchasedAt: i.purchasedAt })),
      previous: existing ? (existing.data as unknown as DeliverySnapshot) : null,
    };
  });
}

/** Generates the delivery acta for a person's open assignment, or regenerates it (same number) while unsigned. */
export async function createOrUpdateDelivery(assignmentId: string, input: DeliveryActaInput, userId: string) {
  return db.$transaction(async (tx) => {
    const a = await assignmentOrThrow(tx, assignmentId);
    if (a.endedAt) throw new DomainError("Esta asignación ya terminó; genere el acta de devolución en su lugar");
    const existing = await tx.acta.findUnique({ where: { assignmentId_type: { assignmentId, type: "DELIVERY" } } });
    assertUnsigned(existing);
    const company = await companyOrThrow(tx);
    const signer = await signerOrThrow(tx, userId);
    const items = await deliveryItems(tx, a);
    checkRows(input.rows, items, a.itemId);

    const byId = new Map(items.map((i) => [i.id, i]));
    const snapshot: DeliverySnapshot = {
      version: 1,
      type: "DELIVERY",
      number: existing?.number ?? (await nextNumber(tx, "DELIVERY", input.issuedAt)),
      issuedAt: input.issuedAt.toISOString(),
      place: await placeFor(tx, a),
      company,
      person: personInfo(a),
      signer,
      observations: input.observations,
      workMode: input.workMode,
      accessories: { cargador: input.cargador, maletin: input.maletin, mouse: input.mouse, soporte: input.soporte },
      otherAccessories: input.otherAccessories,
      rows: input.rows.map((r) => ({ ...itemInfo(byId.get(r.itemId)!), condition: r.condition, accessories: r.accessories })),
    };
    return writeActa(
      tx,
      existing,
      { type: "DELIVERY", assignmentId, personId: a.personId, issuedAt: input.issuedAt, userId, mainItemId: a.itemId },
      snapshot,
    );
  });
}

// ---------- Return ----------

/** Rows of the return acta: those of the delivery acta, else the main item and its linked items now. */
async function returnItems(tx: Tx, a: AssignmentFull) {
  const delivery = await tx.acta.findUnique({ where: { assignmentId_type: { assignmentId: a.id, type: "DELIVERY" } } });
  if (delivery) {
    const snap = delivery.data as unknown as DeliverySnapshot;
    return { delivery, items: snap.rows.map(({ condition, accessories, ...info }) => ({ ...info, deliveredCondition: condition, accessories })) };
  }
  const linked = await tx.item.findMany({ where: { attachedToId: a.itemId }, include: itemInclude, orderBy: { assetTag: "asc" } });
  return { delivery: null, items: [a.item, ...linked].map((i) => ({ ...itemInfo(i), deliveredCondition: undefined, accessories: undefined })) };
}

export async function returnDefaults(assignmentId: string) {
  return db.$transaction(async (tx) => {
    const a = await assignmentOrThrow(tx, assignmentId);
    const { delivery, items } = await returnItems(tx, a);
    const existing = await tx.acta.findUnique({ where: { assignmentId_type: { assignmentId, type: "RETURN" } } });
    return {
      person: personInfo(a),
      endedAt: a.endedAt,
      deliveryNumber: delivery?.number ?? null,
      items,
      previous: existing ? (existing.data as unknown as ReturnSnapshot) : null,
    };
  });
}

/** Generates the return acta once the assignment has ended, or regenerates it while unsigned. */
export async function createOrUpdateReturn(assignmentId: string, input: ReturnActaInput, userId: string) {
  return db.$transaction(async (tx) => {
    const a = await assignmentOrThrow(tx, assignmentId);
    if (!a.endedAt) throw new DomainError("Registre primero la devolución del equipo (Devolver)");
    const existing = await tx.acta.findUnique({ where: { assignmentId_type: { assignmentId, type: "RETURN" } } });
    assertUnsigned(existing);
    const company = await companyOrThrow(tx);
    const signer = await signerOrThrow(tx, userId);
    const { delivery, items } = await returnItems(tx, a);
    checkRows(input.rows, items, a.itemId);

    const byId = new Map(items.map((i) => [i.itemId, i]));
    const snapshot: ReturnSnapshot = {
      version: 1,
      type: "RETURN",
      number: existing?.number ?? (await nextNumber(tx, "RETURN", input.issuedAt)),
      issuedAt: input.issuedAt.toISOString(),
      place: await placeFor(tx, a),
      company,
      person: personInfo(a),
      signer,
      observations: input.observations,
      delivery: delivery ? { number: delivery.number, issuedAt: delivery.issuedAt.toISOString() } : undefined,
      rows: input.rows.map((r) => {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { deliveredCondition, accessories, ...info } = byId.get(r.itemId)!;
        return { ...info, returned: r.returned, condition: r.returned ? r.condition : undefined, notes: r.notes };
      }),
    };
    return writeActa(
      tx,
      existing,
      { type: "RETURN", assignmentId, personId: a.personId, issuedAt: input.issuedAt, userId, mainItemId: a.itemId },
      snapshot,
    );
  });
}

// ---------- Signed copies ----------

/** Checks an upload and returns its type; the message is shown to the user. */
export function checkUpload(bytes: Uint8Array, maxBytes: number, allowed: readonly string[]) {
  if (bytes.length === 0) throw new DomainError("El archivo está vacío");
  if (bytes.length > maxBytes) throw new DomainError(`El archivo supera ${Math.round(maxBytes / 1024 / 1024)} MB`);
  const kind = sniffType(bytes);
  if (!kind || !allowed.includes(kind.ext)) {
    throw new DomainError(`Formato no admitido. Suba un archivo ${allowed.map((e) => e.toUpperCase()).join(", ")}`);
  }
  return kind;
}

/** Stores the signed scan of an acta, replacing any earlier one. */
export async function attachSigned(actaId: string, file: { bytes: Uint8Array; name: string }, userId: string) {
  const acta = await db.acta.findUnique({ where: { id: actaId }, include: { assignment: { select: { itemId: true } } } });
  if (!acta) throw new DomainError("Acta no encontrada");
  const kind = checkUpload(file.bytes, MAX_SIGNED_BYTES, ["pdf", "jpg", "png"]);

  const path = await saveFile(`actas/${new Date().getFullYear()}`, kind.ext, file.bytes);
  try {
    await db.$transaction(async (tx) => {
      await tx.acta.update({
        where: { id: actaId },
        data: {
          signedPath: path,
          signedName: file.name.slice(0, 200) || `${acta.number}.${kind.ext}`,
          signedMime: kind.mime,
          signedSize: file.bytes.length,
          signedAt: new Date(),
          signedById: userId,
        },
      });
      await tx.itemEvent.create({
        data: {
          itemId: acta.assignment.itemId,
          type: "NOTE",
          occurredAt: new Date(),
          notes: `Copia firmada del acta ${acta.number} ${acta.signedPath ? "reemplazada" : "subida"}`,
          createdById: userId,
        },
      });
    });
  } catch (e) {
    await deleteStoredFile(path);
    throw e;
  }
  await deleteStoredFile(acta.signedPath);
}

/** Removes a wrongly uploaded signed copy, which unlocks the acta again. */
export async function removeSigned(actaId: string, userId: string) {
  const acta = await db.acta.findUnique({ where: { id: actaId }, include: { assignment: { select: { itemId: true } } } });
  if (!acta) throw new DomainError("Acta no encontrada");
  if (!acta.signedPath) throw new DomainError("El acta no tiene una copia firmada");
  await db.$transaction(async (tx) => {
    await tx.acta.update({
      where: { id: actaId },
      data: { signedPath: null, signedName: null, signedMime: null, signedSize: null, signedAt: null, signedById: null },
    });
    await tx.itemEvent.create({
      data: {
        itemId: acta.assignment.itemId,
        type: "NOTE",
        occurredAt: new Date(),
        notes: `Copia firmada del acta ${acta.number} eliminada`,
        createdById: userId,
      },
    });
  });
  await deleteStoredFile(acta.signedPath);
}

// ---------- Company letterhead ----------

export async function setLetterhead(bytes: Uint8Array) {
  const kind = checkUpload(bytes, MAX_LETTERHEAD_BYTES, ["jpg", "png"]);
  const current = await db.companySettings.findUnique({ where: { id: 1 } });
  const path = await saveFile("company", kind.ext, bytes);
  try {
    await db.companySettings.upsert({
      where: { id: 1 },
      create: { id: 1, legalName: COMPANY_PLACEHOLDER, letterheadPath: path },
      update: { letterheadPath: path },
    });
  } catch (e) {
    await deleteStoredFile(path);
    throw e;
  }
  await deleteStoredFile(current?.letterheadPath);
}

export async function removeLetterhead() {
  const current = await db.companySettings.findUnique({ where: { id: 1 } });
  if (!current?.letterheadPath) return;
  await db.companySettings.update({ where: { id: 1 }, data: { letterheadPath: null } });
  await deleteStoredFile(current.letterheadPath);
}
