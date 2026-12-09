"use client";

import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { ActionDialog } from "@/components/action-dialog";
import { ConfirmAction } from "@/components/confirm-button";
import { Field } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { deleteLocationAction, saveLocationAction } from "../actions";

type LocationRef = { id: string; name: string; branchId: string };

export function LocationDialog({ location, branches }: { location?: LocationRef; branches: { id: string; name: string }[] }) {
  return (
    <ActionDialog
      title={location ? "Editar ubicación" : "Agregar ubicación"}
      trigger={
        location ? (
          <Button variant="ghost" size="icon-sm" aria-label={`Editar ${location.name}`}>
            <PencilIcon />
          </Button>
        ) : (
          <Button>
            <PlusIcon /> Agregar ubicación
          </Button>
        )
      }
      action={saveLocationAction.bind(null, location?.id ?? null)}
    >
      {(s) => (
        <>
          <Field label="Sucursal *" htmlFor="branchId" error={s.fieldErrors?.branchId}>
            <Select name="branchId" defaultValue={location?.branchId}>
              <SelectTrigger id="branchId" className="w-full">
                <SelectValue placeholder={branches.length ? "Elija una sucursal" : "Agregue primero una sucursal"} />
              </SelectTrigger>
              <SelectContent>
                {branches.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Nombre *" htmlFor="name" error={s.fieldErrors?.name}>
            <Input id="name" name="name" defaultValue={location?.name} required autoFocus />
          </Field>
        </>
      )}
    </ActionDialog>
  );
}

export function DeleteLocationButton({ location, disabled }: { location: LocationRef; disabled: boolean }) {
  if (disabled) {
    return (
      <Button variant="ghost" size="icon-sm" disabled title="En uso por equipos o su historial">
        <Trash2Icon />
      </Button>
    );
  }
  return (
    <ConfirmAction
      title={`¿Eliminar "${location.name}"?`}
      description="Ningún equipo ni historial usa esta ubicación; se eliminará."
      confirmLabel="Eliminar"
      action={() => deleteLocationAction(location.id)}
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label={`Eliminar ${location.name}`}>
          <Trash2Icon />
        </Button>
      }
    />
  );
}
