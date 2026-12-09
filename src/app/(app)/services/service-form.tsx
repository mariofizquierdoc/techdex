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
          <Field label="Type *" htmlFor="type" error={err.type}>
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
          <Field label="Name *" htmlFor="name" error={err.name}>
            <Input id="name" name="name" defaultValue={defaults?.name} placeholder="Base Contabilidad" required />
          </Field>
          <Field label="Number / domain / contract no." htmlFor="identifier" error={err.identifier}>
            <Input id="identifier" name="identifier" defaultValue={defaults?.identifier} placeholder="0991234567" />
          </Field>
          <Field label="Vendor" htmlFor="vendorId" error={err.vendorId} hint="Manage vendors under Settings">
            <OptionalSelect id="vendorId" name="vendorId" options={options.vendors} defaultValue={defaults?.vendorId} />
          </Field>
          <Field label="Part of contract" htmlFor="parentId" error={err.parentId} hint="e.g. a line under its PBX contract">
            <OptionalSelect id="parentId" name="parentId" options={options.contracts} defaultValue={defaults?.parentId} />
          </Field>
          <Field label="Branch" htmlFor="branchId" error={err.branchId}>
            <OptionalSelect id="branchId" name="branchId" options={options.branches} defaultValue={defaults?.branchId} />
          </Field>
          <Field label="Payment method" htmlFor="paymentMethod" error={err.paymentMethod}>
            <Input id="paymentMethod" name="paymentMethod" defaultValue={defaults?.paymentMethod} placeholder="Credit card, cheque, debit…" />
          </Field>

          {!isEdit && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Price" htmlFor="cost" error={err.cost} hint="Per billing period">
                  <Input id="cost" name="cost" inputMode="decimal" placeholder="11.50" />
                </Field>
                <Field label="Billed" htmlFor="billingMonths" error={err.billingMonths}>
                  <BillingSelect />
                </Field>
              </div>
              <Field label="Held by person" htmlFor="personId" error={err.personId}>
                <OptionalSelect id="personId" name="personId" options={options.people} noneLabel="Nobody" />
              </Field>
              <Field label="…or by department" htmlFor="departmentId" error={err.departmentId}>
                <OptionalSelect id="departmentId" name="departmentId" options={options.departments} noneLabel="Nobody" />
              </Field>
              <Field label="Next renewal" htmlFor="renewsAt" error={err.renewsAt}>
                <Input id="renewsAt" name="renewsAt" type="date" />
              </Field>
              <Field label="Started" htmlFor="startedAt" error={err.startedAt} hint="Defaults to today">
                <Input id="startedAt" name="startedAt" type="date" />
              </Field>
            </>
          )}

          <Field label="Details" htmlFor="details" error={err.details} className="sm:col-span-2" hint="Optional, e.g. SIM: eSIM, Plan: 10 GB">
            <SpecsEditor name="details" defaultValue={defaults?.details} namePlaceholder="SIM" valuePlaceholder="eSIM" />
          </Field>
          <Field label="Notes" htmlFor="notes" error={err.notes} className="sm:col-span-2">
            <Textarea id="notes" name="notes" defaultValue={defaults?.notes} rows={3} />
          </Field>
          {isEdit && (
            <p className="text-sm text-muted-foreground sm:col-span-2">
              Holder, price, renewal and status are changed from the service page so every change is recorded in its history.
            </p>
          )}
          <div className="sm:col-span-2">
            <FormError message={state.error} />
          </div>
        </CardContent>
        <CardFooter className="justify-end gap-2">
          <Button variant="outline" asChild>
            <Link href={cancelHref}>Cancel</Link>
          </Button>
          <SubmitButton pending={pending}>{isEdit ? "Save changes" : "Create service"}</SubmitButton>
        </CardFooter>
      </form>
    </Card>
  );
}
