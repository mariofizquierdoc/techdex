import { Prisma, type Service, type ServiceStatus } from "@prisma/client";
import { db } from "./db";
import { DomainError } from "./inventory";
import { dueState } from "./specs";
import type {
  ServiceCostInput,
  ServiceEditInput,
  ServiceHolderInput,
  ServiceInput,
  ServiceNoteInput,
  ServiceRenewInput,
  ServiceStatusInput,
} from "./validation";

type Tx = Prisma.TransactionClient;

/** Monthly equivalent of a service's price, in cents; null for one-off or unpriced services. */
export function monthlyCents(s: Pick<Service, "costCents" | "billingMonths">): number | null {
  if (s.costCents == null || !s.billingMonths) return null;
  return Math.round(s.costCents / s.billingMonths);
}

/** Renewal state: "expired" (overdue), "soon" (within 30 days), "ok". */
export const renewalState = (renewsAt: Date | null | undefined, now = new Date()) => dueState(renewsAt, 30, now);

async function getServiceOrThrow(tx: Tx, id: string) {
  const service = await tx.service.findUnique({ where: { id } });
  if (!service) throw new DomainError("Servicio no encontrado");
  return service;
}

function assertNotCancelled(s: Service) {
  if (s.status === "CANCELLED") throw new DomainError("Este servicio está cancelado y no se puede modificar");
}

async function assertHolder(tx: Tx, personId?: string, departmentId?: string) {
  if (personId && departmentId) throw new DomainError("Elija una persona o un departamento, no ambos");
  if (personId) {
    const p = await tx.person.findUnique({ where: { id: personId } });
    if (!p) throw new DomainError("Persona no encontrada");
    if (!p.active) throw new DomainError(`${p.name} está inactiva`);
  }
  if (departmentId && !(await tx.department.findUnique({ where: { id: departmentId } }))) {
    throw new DomainError("Departamento no encontrado");
  }
}

/** A contract can't be its own parent or a child of one of its children (one level only). */
async function assertParent(tx: Tx, serviceId: string | null, parentId: string | undefined) {
  if (!parentId) return;
  if (parentId === serviceId) throw new DomainError("Un servicio no puede pertenecer a sí mismo");
  const parent = await getServiceOrThrow(tx, parentId);
  if (parent.parentId) throw new DomainError(`${parent.name} ya forma parte de un contrato`);
  if (serviceId && (await tx.service.count({ where: { parentId: serviceId } }))) {
    throw new DomainError("Este servicio tiene sus propias líneas o equipos y no puede ubicarse dentro de un contrato");
  }
}

function editableFields(input: ServiceEditInput) {
  return {
    type: input.type,
    name: input.name,
    identifier: input.identifier ?? null,
    vendorId: input.vendorId ?? null,
    parentId: input.parentId ?? null,
    branchId: input.branchId ?? null,
    paymentMethod: input.paymentMethod ?? null,
    details: input.details ?? Prisma.DbNull,
    notes: input.notes ?? null,
  };
}

/**
 * Creates a service and its CREATED (or IMPORTED) event, which records the starting holder, price
 * and status. Only the importer starts a service in a status other than Active.
 */
export async function createService(
  input: ServiceInput,
  userId: string,
  eventType: "CREATED" | "IMPORTED" = "CREATED",
  status: ServiceStatus = "ACTIVE",
  eventNotes: string | null = null,
) {
  return db.$transaction(async (tx) => {
    await assertHolder(tx, input.personId, input.departmentId);
    await assertParent(tx, null, input.parentId);
    const service = await tx.service.create({
      data: {
        ...editableFields(input),
        costCents: input.cost ?? null,
        billingMonths: input.billingMonths ?? null,
        renewsAt: input.renewsAt ?? null,
        personId: input.personId ?? null,
        departmentId: input.departmentId ?? null,
        status,
      },
    });
    await tx.serviceEvent.create({
      data: {
        serviceId: service.id,
        type: eventType,
        occurredAt: input.startedAt ?? new Date(),
        personId: service.personId,
        departmentId: service.departmentId,
        costCents: service.costCents,
        billingMonths: service.billingMonths,
        renewsAt: service.renewsAt,
        toStatus: service.status,
        notes: eventNotes,
        createdById: userId,
      },
    });
    return service;
  });
}

/** Edits descriptive fields. Holder, price, renewal and status change only through events. */
export async function updateService(id: string, input: ServiceEditInput) {
  return db.$transaction(async (tx) => {
    await getServiceOrThrow(tx, id);
    await assertParent(tx, id, input.parentId);
    return tx.service.update({ where: { id }, data: editableFields(input) });
  });
}

/** Hands the service to a person or a department, or to nobody when both are empty. */
export async function changeServiceHolder(id: string, input: ServiceHolderInput, userId: string) {
  return db.$transaction(async (tx) => {
    const s = await getServiceOrThrow(tx, id);
    assertNotCancelled(s);
    await assertHolder(tx, input.personId, input.departmentId);
    const personId = input.personId ?? null;
    const departmentId = input.departmentId ?? null;
    if (s.personId === personId && s.departmentId === departmentId) throw new DomainError("Ese ya es el responsable");
    await tx.serviceEvent.create({
      data: { serviceId: id, type: "HOLDER_CHANGED", occurredAt: input.occurredAt, personId, departmentId, notes: input.notes ?? null, createdById: userId },
    });
    return tx.service.update({ where: { id }, data: { personId, departmentId } });
  });
}

/** Records a new price; the old one stays in the history. */
export async function changeServiceCost(id: string, input: ServiceCostInput, userId: string) {
  return db.$transaction(async (tx) => {
    const s = await getServiceOrThrow(tx, id);
    assertNotCancelled(s);
    const costCents = input.cost ?? null;
    const billingMonths = input.billingMonths ?? null;
    if (s.costCents === costCents && s.billingMonths === billingMonths) throw new DomainError("El precio no cambió");
    await tx.serviceEvent.create({
      data: { serviceId: id, type: "COST_CHANGED", occurredAt: input.occurredAt, costCents, billingMonths, notes: input.notes ?? null, createdById: userId },
    });
    return tx.service.update({ where: { id }, data: { costCents, billingMonths } });
  });
}

/** Records a renewal and sets the next renewal date. */
export async function renewService(id: string, input: ServiceRenewInput, userId: string) {
  return db.$transaction(async (tx) => {
    const s = await getServiceOrThrow(tx, id);
    assertNotCancelled(s);
    if (s.renewsAt && input.renewsAt <= s.renewsAt) throw new DomainError("La próxima renovación debe ser posterior a la actual");
    await tx.serviceEvent.create({
      data: { serviceId: id, type: "RENEWED", occurredAt: input.occurredAt, renewsAt: input.renewsAt, notes: input.notes ?? null, createdById: userId },
    });
    return tx.service.update({ where: { id }, data: { renewsAt: input.renewsAt } });
  });
}

/** Changes status. Cancelled is final; cancelling a contract also cancels its active lines. */
export async function changeServiceStatus(id: string, input: ServiceStatusInput, userId: string) {
  return db.$transaction(async (tx) => {
    const s = await getServiceOrThrow(tx, id);
    assertNotCancelled(s);
    if (s.status === input.toStatus) throw new DomainError("El servicio ya tiene ese estado");

    const setStatus = async (svc: Service, to: ServiceStatus, notes: string | null) => {
      await tx.serviceEvent.create({
        data: { serviceId: svc.id, type: "STATUS_CHANGED", occurredAt: input.occurredAt, fromStatus: svc.status, toStatus: to, notes, createdById: userId },
      });
      return tx.service.update({ where: { id: svc.id }, data: { status: to } });
    };

    if (input.toStatus === "CANCELLED") {
      const children = await tx.service.findMany({ where: { parentId: id, status: { not: "CANCELLED" } } });
      for (const child of children) await setStatus(child, "CANCELLED", `Contrato ${s.name} cancelado`);
    }
    return setStatus(s, input.toStatus, input.notes ?? null);
  });
}

export async function addServiceNote(id: string, input: ServiceNoteInput, userId: string) {
  return db.$transaction(async (tx) => {
    await getServiceOrThrow(tx, id);
    await tx.serviceEvent.create({
      data: { serviceId: id, type: "NOTE", occurredAt: input.occurredAt, notes: input.notes, createdById: userId },
    });
  });
}

async function serviceDeletionBlocker(tx: Tx | typeof db, id: string) {
  const [history, children, items] = await Promise.all([
    tx.serviceEvent.count({ where: { serviceId: id, type: { notIn: ["CREATED", "IMPORTED"] } } }),
    tx.service.count({ where: { parentId: id } }),
    tx.item.count({ where: { contractId: id } }),
  ]);
  if (history > 0) return "Este servicio tiene historial y no se puede eliminar. Cancélelo en su lugar.";
  if (children > 0 || items > 0) return "Este contrato aún tiene líneas o equipos asociados.";
  return null;
}

export async function canDeleteService(id: string) {
  return (await serviceDeletionBlocker(db, id)) === null;
}

/** Deletes a service entered by mistake (nothing recorded since it was created). */
export async function deleteService(id: string) {
  await db.$transaction(async (tx) => {
    await getServiceOrThrow(tx, id);
    const blocker = await serviceDeletionBlocker(tx, id);
    if (blocker) throw new DomainError(blocker);
    await tx.serviceEvent.deleteMany({ where: { serviceId: id } });
    await tx.service.delete({ where: { id } });
  });
}

/** Vendors referenced by services can only be renamed. */
export async function deleteVendor(vendorId: string) {
  const used = await db.service.count({ where: { vendorId } });
  if (used > 0) throw new DomainError("El proveedor está en uso por servicios y no se puede eliminar. Cámbiele el nombre en su lugar.");
  await db.vendor.delete({ where: { id: vendorId } });
}
