"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Field, FormError, SubmitButton, useFormAction } from "@/components/form";
import { OptionalSelect } from "@/components/optional-select";
import type { ActionState } from "@/lib/action";
import { BILLING_PERIODS, SERVICE_TYPES, SERVICE_TYPE_LABEL } from "@/lib/labels";
import { SpecsEditor } from "../items/specs-editor";

type Option = { id: string; name: string };

export type ServiceFormValues = {
  type: string;
  name: string;
  identifier: string;
  vendorId: string;
  parentId: string;
  branchId: string;
  paymentMethod: string;
  details: [string, string][];
  notes: string;
};

export type ServiceFormOptions = {
  vendors: Option[];
  contracts: Option[];
  branches: Option[];
  people: Option[];
  departments: Option[];
};

export function BillingSelect({ defaultValue = "1", id = "billingMonths" }: { defaultValue?: string; id?: string }) {
  return (
    <Select name="billingMonths" defaultValue={defaultValue}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {BILLING_PERIODS.map(([m, label]) => (
          <SelectItem key={m} value={String(m)}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * Create form (all fields) or edit form (descriptive fields only: holder, price, renewal and
 * status change from the service page so they are recorded in its history).
 */
export function ServiceForm({
  action,
  options,
  defaults,
  cancelHref,
  isEdit = false,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  options: ServiceFormOptions;
  defaults?: Partial<ServiceFormValues>;
  cancelHref: string;
  isEdit?: boolean;
}) {
  const { state, onSubmit, pending } = useFormAction(action, {} as ActionState);
  const err = state.fieldErrors ?? {};

  return (
    <Card>
      <form onSubmit={onSubmit}>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field label="Tipo *" htmlFor="type" error={err.type}>
            <Select name="type" defaultValue={defaults?.type ?? "MOBILE_LINE"}>
              <SelectTrigger id="type" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SERVICE_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>
                    {SERVICE_TYPE_LABEL[t]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Nombre *" htmlFor="name" error={err.name}>
            <Input id="name" name="name" defaultValue={defaults?.name} placeholder="Base Contabilidad" required />
          </Field>
          <Field label="Número / dominio / n.º de contrato" htmlFor="identifier" error={err.identifier}>
            <Input id="identifier" name="identifier" defaultValue={defaults?.identifier} placeholder="0991234567" />
          </Field>
          <Field label="Proveedor" htmlFor="vendorId" error={err.vendorId} hint="Gestione los proveedores en Configuración">
            <OptionalSelect id="vendorId" name="vendorId" options={options.vendors} defaultValue={defaults?.vendorId} />
          </Field>
          <Field label="Parte del contrato" htmlFor="parentId" error={err.parentId} hint="p. ej. una línea dentro de su contrato PBX">
            <OptionalSelect id="parentId" name="parentId" options={options.contracts} defaultValue={defaults?.parentId} />
          </Field>
          <Field label="Sucursal" htmlFor="branchId" error={err.branchId}>
            <OptionalSelect id="branchId" name="branchId" options={options.branches} defaultValue={defaults?.branchId} />
          </Field>
          <Field label="Forma de pago" htmlFor="paymentMethod" error={err.paymentMethod}>
            <Input id="paymentMethod" name="paymentMethod" defaultValue={defaults?.paymentMethod} placeholder="Tarjeta de crédito, cheque, débito…" />
          </Field>

          {!isEdit && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Precio" htmlFor="cost" error={err.cost} hint="Por periodo de facturación">
                  <Input id="cost" name="cost" inputMode="decimal" placeholder="11.50" />
                </Field>
                <Field label="Facturación" htmlFor="billingMonths" error={err.billingMonths}>
                  <BillingSelect />
                </Field>
              </div>
              <Field label="A cargo de la persona" htmlFor="personId" error={err.personId}>
                <OptionalSelect id="personId" name="personId" options={options.people} noneLabel="Nadie" />
              </Field>
              <Field label="…o del departamento" htmlFor="departmentId" error={err.departmentId}>
                <OptionalSelect id="departmentId" name="departmentId" options={options.departments} noneLabel="Nadie" />
              </Field>
              <Field label="Próxima renovación" htmlFor="renewsAt" error={err.renewsAt}>
                <Input id="renewsAt" name="renewsAt" type="date" />
              </Field>
              <Field label="Inicio" htmlFor="startedAt" error={err.startedAt} hint="Por defecto, hoy">
                <Input id="startedAt" name="startedAt" type="date" />
              </Field>
            </>
          )}

          <Field label="Detalles" htmlFor="details" error={err.details} className="sm:col-span-2" hint="Opcional, p. ej. SIM: eSIM, Plan: 10 GB">
            <SpecsEditor name="details" defaultValue={defaults?.details} namePlaceholder="SIM" valuePlaceholder="eSIM" />
          </Field>
          <Field label="Notas" htmlFor="notes" error={err.notes} className="sm:col-span-2">
            <Textarea id="notes" name="notes" defaultValue={defaults?.notes} rows={3} />
          </Field>
          {isEdit && (
            <p className="text-sm text-muted-foreground sm:col-span-2">
              El responsable, el precio, la renovación y el estado se cambian desde la página del servicio para que cada cambio quede en su historial.
            </p>
          )}
          <div className="sm:col-span-2">
            <FormError message={state.error} />
          </div>
        </CardContent>
        <CardFooter className="justify-end gap-2">
          <Button variant="outline" asChild>
            <Link href={cancelHref}>Cancelar</Link>
          </Button>
          <SubmitButton pending={pending}>{isEdit ? "Guardar cambios" : "Crear servicio"}</SubmitButton>
        </CardFooter>
      </form>
    </Card>
  );
}
