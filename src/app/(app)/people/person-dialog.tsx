"use client";

import { PencilIcon, PlusIcon } from "lucide-react";
import { ActionDialog } from "@/components/action-dialog";
import { ConfirmAction } from "@/components/confirm-button";
import { Field } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { OptionalSelect } from "@/components/optional-select";
import { savePersonAction, setPersonActiveAction } from "./actions";

type Option = { id: string; name: string };
type PersonRef = {
  id: string;
  name: string;
  email: string;
  jobTitle: string | null;
  nationalId: string | null;
  departmentId: string | null;
  branchId: string | null;
};

export function PersonDialog({ person, departments, branches }: { person?: PersonRef; departments: Option[]; branches: Option[] }) {
  return (
    <ActionDialog
      title={person ? "Editar persona" : "Agregar persona"}
      trigger={
        person ? (
          <Button variant="ghost" size="icon-sm" aria-label={`Edit ${person.name}`}>
            <PencilIcon />
          </Button>
        ) : (
          <Button>
            <PlusIcon /> Agregar persona
          </Button>
        )
      }
      action={savePersonAction.bind(null, person?.id ?? null)}
      submitLabel={person ? "Guardar" : "Agregar persona"}
    >
      {(s) => (
        <>
          <Field label="Nombre *" htmlFor="name" error={s.fieldErrors?.name}>
            <Input id="name" name="name" defaultValue={person?.name} required autoFocus />
          </Field>
          <Field label="Correo *" htmlFor="email" error={s.fieldErrors?.email}>
            <Input id="email" name="email" type="email" defaultValue={person?.email} required />
          </Field>
          <Field label="Cargo" htmlFor="jobTitle" error={s.fieldErrors?.jobTitle} hint="Se copia en cada nueva asignación">
            <Input id="jobTitle" name="jobTitle" defaultValue={person?.jobTitle ?? ""} placeholder="Diseñador" />
          </Field>
          <Field label="Cédula / pasaporte" htmlFor="nationalId" error={s.fieldErrors?.nationalId} hint="Se imprime en las actas de entrega">
            <Input id="nationalId" name="nationalId" defaultValue={person?.nationalId ?? ""} maxLength={20} autoComplete="off" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Departamento" htmlFor="departmentId" error={s.fieldErrors?.departmentId}>
              <OptionalSelect id="departmentId" name="departmentId" options={departments} defaultValue={person?.departmentId} />
            </Field>
            <Field label="Sucursal" htmlFor="branchId" error={s.fieldErrors?.branchId}>
              <OptionalSelect id="branchId" name="branchId" options={branches} defaultValue={person?.branchId} />
            </Field>
          </div>
        </>
      )}
    </ActionDialog>
  );
}

export function ToggleActiveButton({ person }: { person: { id: string; name: string; active: boolean } }) {
  return (
    <ConfirmAction
      title={person.active ? `Deactivate ${person.name}?` : `Reactivate ${person.name}?`}
      description={
        person.active
          ? "Las personas inactivas conservan su historial pero no pueden recibir equipos. Úselo cuando alguien deja la empresa."
          : "Podrá volver a recibir equipos."
      }
      confirmLabel={person.active ? "Desactivar" : "Reactivar"}
      action={() => setPersonActiveAction(person.id, !person.active)}
      trigger={
        <Button variant="ghost" size="sm">
          {person.active ? "Desactivar" : "Reactivar"}
        </Button>
      }
    />
  );
}
