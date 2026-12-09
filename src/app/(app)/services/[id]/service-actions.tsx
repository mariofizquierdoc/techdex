"use client";

import Link from "next/link";
import type { ServiceStatus } from "@prisma/client";
import { ArrowRightLeftIcon, CalendarSyncIcon, CircleDollarSignIcon, PencilIcon, StickyNoteIcon, Trash2Icon, UserCheckIcon } from "lucide-react";
import { ActionDialog } from "@/components/action-dialog";
import { ConfirmAction } from "@/components/confirm-button";
import { Field } from "@/components/form";
import { OptionalSelect } from "@/components/optional-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toDateInput } from "@/lib/format";
import { SERVICE_STATUSES, SERVICE_STATUS_LABEL } from "@/lib/labels";
import {
  addServiceNoteAction,
  changeCostAction,
  changeHolderAction,
  changeServiceStatusAction,
  deleteServiceAction,
  renewServiceAction,
} from "../actions";
import { BillingSelect } from "../service-form";

type Option = { id: string; name: string };
type ServiceSummary = {
  id: string;
  name: string;
  status: ServiceStatus;
  personId: string | null;
  departmentId: string | null;
  cost: string;
  billingMonths: number | null;
  hasChildren: boolean;
  deletable: boolean;
};

function DateField({ error }: { error?: string[] }) {
  return (
    <Field label="Fecha *" htmlFor="occurredAt" error={error} hint="Cuándo ocurrió realmente">
      <Input id="occurredAt" name="occurredAt" type="date" defaultValue={toDateInput(new Date())} required />
    </Field>
  );
}

function NotesField({ label = "Notas", error, required = false }: { label?: string; error?: string[]; required?: boolean }) {
  return (
    <Field label={label} htmlFor="notes" error={error}>
      <Textarea id="notes" name="notes" rows={3} required={required} />
    </Field>
  );
}

export function ServiceActions({ service, people, departments }: { service: ServiceSummary; people: Option[]; departments: Option[] }) {
  const cancelled = service.status === "CANCELLED";
  const statusOptions = SERVICE_STATUSES.filter((s) => s !== service.status);

  return (
    <div className="flex flex-wrap gap-2">
      {!cancelled && (
        <>
          <ActionDialog
            title="Cambiar responsable"
            description="Deje ambos vacíos si nadie lo tiene ahora."
            trigger={
              <Button>
                <UserCheckIcon /> Responsable
              </Button>
            }
            action={changeHolderAction.bind(null, service.id)}
            submitLabel="Guardar"
          >
            {(s) => (
              <>
                <Field label="Persona" htmlFor="personId" error={s.fieldErrors?.personId}>
                  <OptionalSelect id="personId" name="personId" options={people} defaultValue={service.personId} noneLabel="Nadie" />
                </Field>
                <Field label="…o departamento" htmlFor="departmentId" error={s.fieldErrors?.departmentId}>
                  <OptionalSelect id="departmentId" name="departmentId" options={departments} defaultValue={service.departmentId} noneLabel="Nadie" />
                </Field>
                <DateField error={s.fieldErrors?.occurredAt} />
                <NotesField error={s.fieldErrors?.notes} />
              </>
            )}
          </ActionDialog>

          <ActionDialog
            title="Cambiar precio"
            trigger={
              <Button variant="outline">
                <CircleDollarSignIcon /> Precio
              </Button>
            }
            action={changeCostAction.bind(null, service.id)}
            submitLabel="Guardar"
          >
            {(s) => (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Precio" htmlFor="cost" error={s.fieldErrors?.cost} hint="Por periodo de facturación">
                    <Input id="cost" name="cost" inputMode="decimal" defaultValue={service.cost} />
                  </Field>
                  <Field label="Facturación" htmlFor="billingMonths" error={s.fieldErrors?.billingMonths}>
                    <BillingSelect defaultValue={String(service.billingMonths ?? 0)} />
                  </Field>
                </div>
                <DateField error={s.fieldErrors?.occurredAt} />
                <NotesField error={s.fieldErrors?.notes} />
              </>
            )}
          </ActionDialog>

          <ActionDialog
            title="Registrar renovación"
            trigger={
              <Button variant="outline">
                <CalendarSyncIcon /> Renovar
              </Button>
            }
            action={renewServiceAction.bind(null, service.id)}
            submitLabel="Guardar"
          >
            {(s) => (
              <>
                <Field label="Próxima renovación *" htmlFor="renewsAt" error={s.fieldErrors?.renewsAt}>
                  <Input id="renewsAt" name="renewsAt" type="date" required />
                </Field>
                <DateField error={s.fieldErrors?.occurredAt} />
                <NotesField error={s.fieldErrors?.notes} />
              </>
            )}
          </ActionDialog>

          <ActionDialog
            title="Cambiar estado"
            description={
              service.hasChildren
                ? "Cancelar un contrato también cancela sus líneas activas. La cancelación es definitiva."
                : "La cancelación es definitiva; el servicio y su historial se conservan."
            }
            trigger={
              <Button variant="outline">
                <ArrowRightLeftIcon /> Estado
              </Button>
            }
            action={changeServiceStatusAction.bind(null, service.id)}
            submitLabel="Actualizar estado"
          >
            {(s) => (
              <>
                <Field label="Nuevo estado *" htmlFor="toStatus" error={s.fieldErrors?.toStatus}>
                  <Select name="toStatus" defaultValue={statusOptions[0]}>
                    <SelectTrigger id="toStatus" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {statusOptions.map((st) => (
                        <SelectItem key={st} value={st}>
                          {SERVICE_STATUS_LABEL[st]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <DateField error={s.fieldErrors?.occurredAt} />
                <NotesField error={s.fieldErrors?.notes} />
              </>
            )}
          </ActionDialog>
        </>
      )}

      <ActionDialog
        title="Agregar nota"
        trigger={
          <Button variant="outline">
            <StickyNoteIcon /> Nota
          </Button>
        }
        action={addServiceNoteAction.bind(null, service.id)}
        submitLabel="Agregar nota"
      >
        {(s) => (
          <>
            <DateField error={s.fieldErrors?.occurredAt} />
            <NotesField label="Nota *" required error={s.fieldErrors?.notes} />
          </>
        )}
      </ActionDialog>

      <Button variant="outline" asChild>
        <Link href={`/services/${service.id}/edit`}>
          <PencilIcon /> Editar
        </Link>
      </Button>

      {service.deletable && (
        <ConfirmAction
          title={`Delete ${service.name}?`}
          description="Úselo solo para un servicio ingresado por error. Cuando tenga historial, cancélelo en su lugar."
          confirmLabel="Eliminar"
          action={() => deleteServiceAction(service.id)}
          trigger={
            <Button variant="destructive" size="icon" aria-label="Eliminar servicio" title="Eliminar servicio">
              <Trash2Icon />
            </Button>
          }
        />
      )}
    </div>
  );
}
