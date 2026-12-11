"use client";

import * as React from "react";
import { Trash2Icon, UploadIcon } from "lucide-react";
import { toast } from "sonner";
import { ConfirmAction } from "@/components/confirm-button";
import { Field, FormError, SubmitButton, useFormAction } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ActionState } from "@/lib/action";
import { removeLetterheadAction, saveCompanyAction, uploadLetterheadAction } from "../actions";

type Company = { legalName: string; ruc: string; address: string; city: string; itContact: string };

/** Toasts each successful submit. */
function useToastOnOk(state: ActionState, after?: () => void) {
  const afterRef = React.useRef(after);
  React.useEffect(() => {
    afterRef.current = after;
  });
  React.useEffect(() => {
    if (state.ok) {
      toast.success(state.message ?? "Guardado");
      afterRef.current?.();
    }
  }, [state]);
}

export function CompanyForm({ company }: { company: Company }) {
  const { state, onSubmit, pending } = useFormAction(saveCompanyAction, {} as ActionState);
  useToastOnOk(state);
  const e = state.fieldErrors;
  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <Field label="Razón social *" htmlFor="legalName" error={e?.legalName} hint="Tal como debe aparecer en las actas, p. ej. MED-EC S.A.">
        <Input id="legalName" name="legalName" defaultValue={company.legalName} required maxLength={200} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="RUC" htmlFor="ruc" error={e?.ruc}>
          <Input id="ruc" name="ruc" defaultValue={company.ruc} inputMode="numeric" maxLength={13} />
        </Field>
        <Field label="Ciudad" htmlFor="city" error={e?.city} hint="Se usa como lugar si la persona no tiene sucursal">
          <Input id="city" name="city" defaultValue={company.city} maxLength={100} />
        </Field>
      </div>
      <Field label="Dirección" htmlFor="address" error={e?.address}>
        <Input id="address" name="address" defaultValue={company.address} maxLength={300} />
      </Field>
      <Field
        label="Contacto para reportar daños o pérdidas"
        htmlFor="itContact"
        error={e?.itContact}
        hint="Aparece en las obligaciones del colaborador, p. ej. Soporte Técnico (soporte@empresa.com)"
      >
        <Input id="itContact" name="itContact" defaultValue={company.itContact} maxLength={200} />
      </Field>
      <FormError message={state.error} />
      <div>
        <SubmitButton pending={pending}>Guardar</SubmitButton>
      </div>
    </form>
  );
}

/** mode: how the current image prints ("page" background or header "logo"); null when there is none. */
export function LetterheadForm({ mode, version }: { mode: "page" | "logo" | null; version: string }) {
  const hasLetterhead = mode !== null;
  const formRef = React.useRef<HTMLFormElement>(null);
  const { state, onSubmit, pending } = useFormAction(uploadLetterheadAction, {} as ActionState);
  useToastOnOk(state, () => formRef.current?.reset());
  return (
    <div className="grid gap-4 sm:grid-cols-[180px_1fr]">
      <div className="grid content-start gap-1.5">
        <div className="flex aspect-[210/297] items-center justify-center overflow-hidden rounded-md border bg-muted/40 p-1">
          {hasLetterhead ? (
            // eslint-disable-next-line @next/next/no-img-element -- served by our own authenticated route
            <img src={`/settings/company/letterhead?v=${version}`} alt="Membrete actual" className="max-h-full max-w-full object-contain" />
          ) : (
            <span className="px-3 text-center text-xs text-muted-foreground">Sin membrete</span>
          )}
        </div>
        {mode && (
          <p className="text-xs text-muted-foreground">
            {mode === "page" ? "Se imprime como fondo de página completa." : "Se imprime como logotipo en el encabezado."}
          </p>
        )}
      </div>
      <form ref={formRef} onSubmit={onSubmit} className="grid content-start gap-3">
        <Field
          label={hasLetterhead ? "Reemplazar membrete" : "Subir membrete"}
          htmlFor="file"
          error={state.fieldErrors?.file}
          hint="JPG o PNG, hasta 5 MB: el membrete de página A4 completa, o solo el logotipo."
        >
          <Input id="file" name="file" type="file" accept="image/jpeg,image/png" required />
        </Field>
        <FormError message={state.error} />
        <div className="flex flex-wrap gap-2">
          <SubmitButton pending={pending}>
            <UploadIcon /> Subir
          </SubmitButton>
          {hasLetterhead && (
            <ConfirmAction
              title="¿Quitar el membrete?"
              description="Las actas se descargarán sin imagen de fondo."
              confirmLabel="Quitar"
              action={removeLetterheadAction}
              trigger={
                <Button type="button" variant="outline">
                  <Trash2Icon /> Quitar
                </Button>
              }
            />
          )}
        </div>
      </form>
    </div>
  );
}
