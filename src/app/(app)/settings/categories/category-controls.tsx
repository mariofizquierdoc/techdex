"use client";

import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { ActionDialog } from "@/components/action-dialog";
import { ConfirmAction } from "@/components/confirm-button";
import { Field } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { deleteCategoryAction, saveCategoryAction } from "../actions";

type Category = { id: string; name: string; prefix: string };

export function CategoryDialog({ category }: { category?: Category }) {
  return (
    <ActionDialog
      title={category ? "Editar categoría" : "Agregar categoría"}
      trigger={
        category ? (
          <Button variant="ghost" size="icon-sm" aria-label={`Editar ${category.name}`}>
            <PencilIcon />
          </Button>
        ) : (
          <Button>
            <PlusIcon /> Agregar categoría
          </Button>
        )
      }
      action={saveCategoryAction.bind(null, category?.id ?? null)}
    >
      {(s) => (
        <>
          <Field label="Nombre *" htmlFor="name" error={s.fieldErrors?.name}>
            <Input id="name" name="name" defaultValue={category?.name} required autoFocus />
          </Field>
          <Field
            label="Prefijo del código *"
            htmlFor="prefix"
            error={s.fieldErrors?.prefix}
            hint="Los equipos nuevos reciben códigos como PREFIJO-0001. Cambiarlo no renombra los códigos existentes."
          >
            <Input id="prefix" name="prefix" defaultValue={category?.prefix} required maxLength={5} className="w-32 font-mono uppercase" />
          </Field>
        </>
      )}
    </ActionDialog>
  );
}

export function DeleteCategoryButton({ category, disabled }: { category: Category; disabled: boolean }) {
  if (disabled) {
    return (
      <Button variant="ghost" size="icon-sm" disabled title="En uso por equipos">
        <Trash2Icon />
      </Button>
    );
  }
  return (
    <ConfirmAction
      title={`¿Eliminar "${category.name}"?`}
      description="Esta categoría no tiene equipos y se eliminará."
      confirmLabel="Eliminar"
      action={() => deleteCategoryAction(category.id)}
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label={`Eliminar ${category.name}`}>
          <Trash2Icon />
        </Button>
      }
    />
  );
}
