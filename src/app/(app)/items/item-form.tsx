"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Field, FormError, SubmitButton, useFormAction } from "@/components/form";
import type { ActionState } from "@/lib/action";
import { OWNERSHIPS, OWNERSHIP_LABEL } from "@/lib/labels";
import { OptionalSelect } from "@/components/optional-select";
import { SpecsEditor } from "./specs-editor";

export type ItemFormValues = {
  assetTag: string;
  serialNumber: string;
  categoryId: string;
  brand: string;
  model: string;
  description: string;
  specs: [string, string][];
  condition: string;
  purchasePrice: string;
  purchasedAt: string;
  invoiceNumber: string;
  warrantyExpiresAt: string;
  locationId: string;
  ownership: string;
  contractId: string;
};

export function ItemForm({
  action,
  categories,
  locations,
  contracts,
  defaults,
  cancelHref,
  isEdit = false,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  categories: { id: string; name: string }[];
  locations: { id: string; name: string }[];
  /** Lease / outsourcing contracts (services) a non-owned item can belong to. */
  contracts: { id: string; name: string }[];
  defaults?: Partial<ItemFormValues>;
  cancelHref: string;
  isEdit?: boolean;
}) {
  const { state, onSubmit, pending } = useFormAction(action, {} as ActionState);
  const err = state.fieldErrors ?? {};

  return (
    <Card>
      <form onSubmit={onSubmit}>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field
            label={isEdit ? "Código *" : "Código"}
            htmlFor="assetTag"
            error={err.assetTag}
            hint={isEdit ? "Su código interno, p. ej. LT-0042" : "Déjelo vacío para generarlo según la categoría, p. ej. LT-0042"}
          >
            <Input id="assetTag" name="assetTag" defaultValue={defaults?.assetTag} required={isEdit} placeholder={isEdit ? undefined : "Automático"} />
          </Field>
          <Field label="N.º de serie" htmlFor="serialNumber" error={err.serialNumber}>
            <Input id="serialNumber" name="serialNumber" defaultValue={defaults?.serialNumber} />
          </Field>
          <Field label="Categoría *" htmlFor="categoryId" error={err.categoryId}>
            <Select name="categoryId" defaultValue={defaults?.categoryId}>
              <SelectTrigger id="categoryId" className="w-full">
                <SelectValue placeholder="Elija una categoría" />
              </SelectTrigger>
              <SelectContent>
                {categories.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Marca" htmlFor="brand" error={err.brand}>
              <Input id="brand" name="brand" defaultValue={defaults?.brand} placeholder="Dell" />
            </Field>
            <Field label="Modelo" htmlFor="model" error={err.model}>
              <Input id="model" name="model" defaultValue={defaults?.model} placeholder="Latitude 5440" />
            </Field>
          </div>
          <Field label="Descripción *" htmlFor="description" error={err.description} className="sm:col-span-2">
            <Input
              id="description"
              name="description"
              defaultValue={defaults?.description}
              placeholder='Portátil 14", 16 GB RAM, SSD 512 GB'
              required
            />
          </Field>
          <Field label="Especificaciones" htmlFor="specs" error={err.specs} className="sm:col-span-2" hint="Detalles opcionales como RAM, CPU, almacenamiento, pantalla">
            <SpecsEditor defaultValue={defaults?.specs} />
          </Field>
          <Field label="Precio de compra" htmlFor="purchasePrice" error={err.purchasePrice}>
            <Input id="purchasePrice" name="purchasePrice" inputMode="decimal" defaultValue={defaults?.purchasePrice} placeholder="1299.00" />
          </Field>
          <Field label="Fecha de compra" htmlFor="purchasedAt" error={err.purchasedAt}>
            <Input id="purchasedAt" name="purchasedAt" type="date" defaultValue={defaults?.purchasedAt} />
          </Field>
          <Field label="Propiedad" htmlFor="ownership" error={err.ownership} hint="Arrendado o tercerizado, p. ej. impresoras por contrato">
            <Select name="ownership" defaultValue={defaults?.ownership ?? "OWNED"}>
              <SelectTrigger id="ownership" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {OWNERSHIPS.map((o) => (
                  <SelectItem key={o} value={o}>
                    {OWNERSHIP_LABEL[o]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Contrato" htmlFor="contractId" error={err.contractId} hint="Para equipos arrendados o tercerizados; se ignora si es propio">
            <OptionalSelect id="contractId" name="contractId" options={contracts} defaultValue={defaults?.contractId} />
          </Field>
          <Field label="N.º de factura / OC" htmlFor="invoiceNumber" error={err.invoiceNumber}>
            <Input id="invoiceNumber" name="invoiceNumber" defaultValue={defaults?.invoiceNumber} placeholder="INV-2026-0142" />
          </Field>
          <Field label="Garantía hasta" htmlFor="warrantyExpiresAt" error={err.warrantyExpiresAt}>
            <Input id="warrantyExpiresAt" name="warrantyExpiresAt" type="date" defaultValue={defaults?.warrantyExpiresAt} />
          </Field>
          {!isEdit && (
            <Field label="Ubicación" htmlFor="locationId" error={err.locationId} hint="Dónde está guardado ahora">
              <Select name="locationId" defaultValue={defaults?.locationId}>
                <SelectTrigger id="locationId" className="w-full">
                  <SelectValue placeholder={locations.length ? "Elija una ubicación" : "Aún no hay ubicaciones"} />
                </SelectTrigger>
                <SelectContent>
                  {locations.map((l) => (
                    <SelectItem key={l.id} value={l.id}>
                      {l.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
          {!isEdit && (
            <Field
              label="Notas de condición"
              htmlFor="condition"
              error={err.condition}
              className="sm:col-span-2"
              hint='p. ej. "nuevo en caja", "bueno 7/10", "pantalla rayada"'
            >
              <Textarea id="condition" name="condition" defaultValue={defaults?.condition} rows={3} />
            </Field>
          )}
          {isEdit && (
            <p className="text-sm text-muted-foreground sm:col-span-2">
              La condición, el estado, el responsable y la ubicación se cambian desde la página del equipo para que cada cambio quede en su historial.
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
          <SubmitButton pending={pending}>{isEdit ? "Guardar cambios" : "Crear equipo"}</SubmitButton>
        </CardFooter>
      </form>
    </Card>
  );
}
