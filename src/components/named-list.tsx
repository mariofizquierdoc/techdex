"use client";

import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { ActionDialog } from "@/components/action-dialog";
import { ConfirmAction } from "@/components/confirm-button";
import { Field } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ActionState } from "@/lib/action";

export type NamedRow = { id: string; name: string; count: number; inUse: boolean };

/**
 * Admin table for a simple managed list (branches, departments, vendors): add, rename, and
 * delete when nothing uses the entry.
 */
export function NamedList({
  noun,
  gender,
  countLabel,
  rows,
  saveAction,
  deleteAction,
}: {
  /** Singular, lower case: "sucursal". */
  noun: string;
  /** Grammatical gender of the noun, for "este/esta". */
  gender: "m" | "f";
  countLabel: string;
  rows: NamedRow[];
  saveAction: (id: string | null, prev: ActionState, formData: FormData) => Promise<ActionState>;
  deleteAction: (id: string) => Promise<ActionState>;
}) {
  const dialog = (row?: NamedRow) => (
    <ActionDialog
      title={row ? `Cambiar nombre: ${noun}` : `Agregar ${noun}`}
      trigger={
        row ? (
          <Button variant="ghost" size="icon-sm" aria-label={`Cambiar nombre de ${row.name}`}>
            <PencilIcon />
          </Button>
        ) : (
          <Button>
            <PlusIcon /> Agregar {noun}
          </Button>
        )
      }
      action={saveAction.bind(null, row?.id ?? null)}
    >
      {(s) => (
        <Field label="Nombre *" htmlFor="name" error={s.fieldErrors?.name}>
          <Input id="name" name="name" defaultValue={row?.name} required autoFocus />
        </Field>
      )}
    </ActionDialog>
  );

  return (
    <>
      <div className="flex justify-end">{dialog()}</div>
      <div className="rounded-xl border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nombre</TableHead>
              <TableHead className="text-right">{countLabel}</TableHead>
              <TableHead className="w-0" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={3} className="h-24 text-center text-muted-foreground">
                  Aún no hay nada aquí.
                </TableCell>
              </TableRow>
            )}
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-medium">{r.name}</TableCell>
                <TableCell className="text-right tabular-nums">{r.count}</TableCell>
                <TableCell>
                  <div className="flex justify-end gap-1">
                    {dialog(r)}
                    {r.inUse ? (
                      <Button variant="ghost" size="icon-sm" disabled title="En uso; cámbiele el nombre en su lugar">
                        <Trash2Icon />
                      </Button>
                    ) : (
                      <ConfirmAction
                        title={`¿Eliminar "${r.name}"?`}
                        description={`Nada usa ${gender === "f" ? "esta" : "este"} ${noun}; se eliminará.`}
                        confirmLabel="Eliminar"
                        action={() => deleteAction(r.id)}
                        trigger={
                          <Button variant="ghost" size="icon-sm" aria-label={`Eliminar ${r.name}`}>
                            <Trash2Icon />
                          </Button>
                        }
                      />
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
