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
    <Field label="Date *" htmlFor="occurredAt" error={error} hint="When it actually happened">
      <Input id="occurredAt" name="occurredAt" type="date" defaultValue={toDateInput(new Date())} required />
    </Field>
  );
}

function NotesField({ label = "Notes", error, required = false }: { label?: string; error?: string[]; required?: boolean }) {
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
            title="Change holder"
            description="Leave both empty if nobody holds it now."
            trigger={
              <Button>
                <UserCheckIcon /> Holder
              </Button>
            }
            action={changeHolderAction.bind(null, service.id)}
            submitLabel="Save"
          >
            {(s) => (
              <>
                <Field label="Person" htmlFor="personId" error={s.fieldErrors?.personId}>
                  <OptionalSelect id="personId" name="personId" options={people} defaultValue={service.personId} noneLabel="Nobody" />
                </Field>
                <Field label="…or department" htmlFor="departmentId" error={s.fieldErrors?.departmentId}>
                  <OptionalSelect id="departmentId" name="departmentId" options={departments} defaultValue={service.departmentId} noneLabel="Nobody" />
                </Field>
                <DateField error={s.fieldErrors?.occurredAt} />
                <NotesField error={s.fieldErrors?.notes} />
              </>
            )}
          </ActionDialog>

          <ActionDialog
            title="Change price"
            trigger={
              <Button variant="outline">
                <CircleDollarSignIcon /> Price
              </Button>
            }
            action={changeCostAction.bind(null, service.id)}
            submitLabel="Save"
          >
            {(s) => (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Price" htmlFor="cost" error={s.fieldErrors?.cost} hint="Per billing period">
                    <Input id="cost" name="cost" inputMode="decimal" defaultValue={service.cost} />
                  </Field>
                  <Field label="Billed" htmlFor="billingMonths" error={s.fieldErrors?.billingMonths}>
                    <BillingSelect defaultValue={String(service.billingMonths ?? 0)} />
                  </Field>
                </div>
                <DateField error={s.fieldErrors?.occurredAt} />
                <NotesField error={s.fieldErrors?.notes} />
              </>
            )}
          </ActionDialog>

          <ActionDialog
            title="Record renewal"
            trigger={
              <Button variant="outline">
                <CalendarSyncIcon /> Renew
              </Button>
            }
            action={renewServiceAction.bind(null, service.id)}
            submitLabel="Save"
          >
            {(s) => (
              <>
                <Field label="Next renewal *" htmlFor="renewsAt" error={s.fieldErrors?.renewsAt}>
                  <Input id="renewsAt" name="renewsAt" type="date" required />
                </Field>
                <DateField error={s.fieldErrors?.occurredAt} />
                <NotesField error={s.fieldErrors?.notes} />
              </>
            )}
          </ActionDialog>

          <ActionDialog
            title="Change status"
            description={
              service.hasChildren
                ? "Cancelling a contract also cancels its active lines. Cancelled is final."
                : "Cancelled is final; the service and its history are kept."
            }
            trigger={
              <Button variant="outline">
                <ArrowRightLeftIcon /> Status
              </Button>
            }
            action={changeServiceStatusAction.bind(null, service.id)}
            submitLabel="Update status"
          >
            {(s) => (
              <>
                <Field label="New status *" htmlFor="toStatus" error={s.fieldErrors?.toStatus}>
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
        title="Add note"
        trigger={
          <Button variant="outline">
            <StickyNoteIcon /> Note
          </Button>
        }
        action={addServiceNoteAction.bind(null, service.id)}
        submitLabel="Add note"
      >
        {(s) => (
          <>
            <DateField error={s.fieldErrors?.occurredAt} />
            <NotesField label="Note *" required error={s.fieldErrors?.notes} />
          </>
        )}
      </ActionDialog>

      <Button variant="outline" asChild>
        <Link href={`/services/${service.id}/edit`}>
          <PencilIcon /> Edit
        </Link>
      </Button>

      {service.deletable && (
        <ConfirmAction
          title={`Delete ${service.name}?`}
          description="Use this only for a service entered by mistake. Once it has history, cancel it instead."
          confirmLabel="Delete"
          action={() => deleteServiceAction(service.id)}
          trigger={
            <Button variant="destructive" size="icon" aria-label="Delete service" title="Delete service">
              <Trash2Icon />
            </Button>
          }
        />
      )}
    </div>
  );
}
