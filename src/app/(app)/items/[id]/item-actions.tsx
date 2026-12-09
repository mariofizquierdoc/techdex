"use client";

import * as React from "react";
import Link from "next/link";
import type { ItemStatus } from "@prisma/client";
import {
  ArrowRightLeftIcon,
  LinkIcon,
  MapPinIcon,
  PencilIcon,
  StickyNoteIcon,
  Trash2Icon,
  UndoIcon,
  UnlinkIcon,
  UserCheckIcon,
  WrenchIcon,
} from "lucide-react";
import { ActionDialog } from "@/components/action-dialog";
import { ConfirmAction } from "@/components/confirm-button";
import { Field } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toDateInput } from "@/lib/format";
import { ITEM_STATUSES, STATUS_LABEL } from "@/lib/labels";
import {
  addNoteAction,
  assignItemAction,
  attachItemAction,
  detachItemAction,
  changeStatusAction,
  deleteItemAction,
  moveItemAction,
  recordRepairAction,
  unassignItemAction,
} from "../actions";

type PersonOption = { id: string; name: string; jobTitle: string; locationId: string };
type LocationOption = { id: string; name: string };
type Option = { id: string; name: string };
type ItemSummary = {
  id: string;
  assetTag: string;
  status: ItemStatus;
  assigneeName: string | null;
  locationId: string | null;
  /** Attached to another item: it follows that item and can't be assigned, returned or moved on its own. */
  attached: boolean;
  /** Only items without history beyond their purchase can be deleted. */
  deletable: boolean;
};

// Radix Select can't hold an empty value; this stands for "no location / keep current".
const NONE = "__none";

function LocationSelect({
  locations,
  value,
  defaultValue,
  onValueChange,
  error,
  label = "Ubicación",
  hint,
  noneLabel = "Sin ubicación",
}: {
  locations: LocationOption[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (v: string) => void;
  error?: string[];
  label?: string;
  hint?: string;
  noneLabel?: string;
}) {
  const [inner, setInner] = React.useState(defaultValue || NONE);
  const current = value !== undefined ? value || NONE : inner;
  return (
    <Field label={label} htmlFor="locationId" error={error} hint={hint}>
      <input type="hidden" name="locationId" value={current === NONE ? "" : current} />
      <Select
        value={current}
        onValueChange={(v) => {
          setInner(v);
          onValueChange?.(v === NONE ? "" : v);
        }}
      >
        <SelectTrigger id="locationId" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>{noneLabel}</SelectItem>
          {locations.map((l) => (
            <SelectItem key={l.id} value={l.id}>
              {l.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

const today = () => toDateInput(new Date());

function DateField({ error }: { error?: string[] }) {
  return (
    <Field label="Fecha *" htmlFor="occurredAt" error={error} hint="Cuándo ocurrió realmente">
      <Input id="occurredAt" name="occurredAt" type="date" defaultValue={today()} required />
    </Field>
  );
}

function NotesField({ label = "Notas", error, required = false, placeholder }: { label?: string; error?: string[]; required?: boolean; placeholder?: string }) {
  return (
    <Field label={label} htmlFor="notes" error={error}>
      <Textarea id="notes" name="notes" rows={3} required={required} placeholder={placeholder} />
    </Field>
  );
}

function AssignFields({
  people,
  departments,
  locations,
  error,
}: {
  people: PersonOption[];
  departments: Option[];
  locations: LocationOption[];
  error: Record<string, string[] | undefined>;
}) {
  const [kind, setKind] = React.useState<"person" | "department">("person");
  const [jobTitle, setJobTitle] = React.useState("");
  const [locationId, setLocationId] = React.useState("");

  return (
    <>
      <div className="flex gap-1 rounded-lg bg-muted p-1 text-sm" role="radiogroup" aria-label="Asignar a">
        {(["person", "department"] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={kind === k}
            onClick={() => setKind(k)}
            className={`flex-1 rounded-md px-3 py-1.5 capitalize ${kind === k ? "bg-background font-medium shadow-sm" : "text-muted-foreground"}`}
          >
            {k === "person" ? "Persona" : "Departamento"}
          </button>
        ))}
      </div>
      {kind === "department" ? (
        <>
          <Field label="Departamento *" htmlFor="departmentId" error={error.departmentId ?? error.personId}>
            <Select name="departmentId">
              <SelectTrigger id="departmentId" className="w-full">
                <SelectValue placeholder={departments.length ? "Elija un departamento" : "No hay departamentos; agregue uno en Configuración"} />
              </SelectTrigger>
              <SelectContent>
                {departments.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <LocationSelect locations={locations} value={locationId} onValueChange={setLocationId} error={error.locationId} />
          <DateField error={error.occurredAt} />
          <NotesField error={error.notes} />
        </>
      ) : (
        <PersonAssignFields
          people={people}
          locations={locations}
          error={error}
          jobTitle={jobTitle}
          setJobTitle={setJobTitle}
          locationId={locationId}
          setLocationId={setLocationId}
        />
      )}
    </>
  );
}

function PersonAssignFields({
  people,
  locations,
  error,
  jobTitle,
  setJobTitle,
  locationId,
  setLocationId,
}: {
  people: PersonOption[];
  locations: LocationOption[];
  error: Record<string, string[] | undefined>;
  jobTitle: string;
  setJobTitle: (v: string) => void;
  locationId: string;
  setLocationId: (v: string) => void;
}) {
  return (
    <>
      <Field label="Persona *" htmlFor="personId" error={error.personId}>
        <Select
          name="personId"
          onValueChange={(id) => {
            const p = people.find((x) => x.id === id);
            setJobTitle(p?.jobTitle ?? "");
            setLocationId(p?.locationId ?? "");
          }}
        >
          <SelectTrigger id="personId" className="w-full">
            <SelectValue placeholder={people.length ? "Elija una persona" : "No hay personas activas; agregue una primero"} />
          </SelectTrigger>
          <SelectContent>
            {people.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Cargo" htmlFor="jobTitle" error={error.jobTitle} hint="También actualiza el cargo de la persona">
          <Input id="jobTitle" name="jobTitle" value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} placeholder="Diseñador" />
        </Field>
        <LocationSelect locations={locations} value={locationId} onValueChange={setLocationId} error={error.locationId} />
      </div>
      <DateField error={error.occurredAt} />
      <NotesField error={error.notes} />
    </>
  );
}

export function DetachButton({ itemId, assetTag }: { itemId: string; assetTag: string }) {
  return (
    <ActionDialog
      title={`Detach ${assetTag}`}
      description="Conserva su responsable y ubicación actuales, y desde ahora se gestiona por separado."
      trigger={
        <Button variant="ghost" size="sm">
          <UnlinkIcon /> Desvincular
        </Button>
      }
      action={detachItemAction.bind(null, itemId)}
      submitLabel="Desvincular"
    >
      {(s) => (
        <>
          <DateField error={s.fieldErrors?.occurredAt} />
          <NotesField error={s.fieldErrors?.notes} />
        </>
      )}
    </ActionDialog>
  );
}

export function ItemActions({
  item,
  people,
  departments,
  locations,
  attachTargets,
}: {
  item: ItemSummary;
  people: PersonOption[];
  departments: Option[];
  locations: LocationOption[];
  attachTargets: Option[];
}) {
  const assigned = !!item.assigneeName;
  const retired = item.status === "RETIRED";
  // An attached item follows its parent; on its own it can only go in and out of repair.
  const statusOptions = ITEM_STATUSES.filter(
    (s) =>
      s !== item.status &&
      (s !== "IN_USE" || assigned) &&
      (!item.attached || s === "IN_REPAIR" || item.status === "IN_REPAIR"),
  );

  if (item.attached) {
    return (
      <div className="flex flex-wrap gap-2">
        <DetachButton itemId={item.id} assetTag={item.assetTag} />
        <RepairNoteStatusEdit item={item} statusOptions={statusOptions} />
      </div>
    );
  }

  return (
    <div className="flex flex-wrap gap-2">
      {!retired && (
        <ActionDialog
          title={assigned ? "Reasignar equipo" : "Asignar equipo"}
          description={
            assigned
              ? `Actualmente lo tiene ${item.assigneeName}. Elija la misma persona para registrar un nuevo cargo o ubicación.`
              : "Entregue este equipo a alguien."
          }
          trigger={
            <Button>
              <UserCheckIcon /> {assigned ? "Reasignar" : "Asignar"}
            </Button>
          }
          action={assignItemAction.bind(null, item.id)}
          submitLabel="Asignar"
        >
          {(s) => <AssignFields people={people} departments={departments} locations={locations} error={s.fieldErrors ?? {}} />}
        </ActionDialog>
      )}

      {assigned && (
        <ActionDialog
          title="Devolver equipo"
          description={`Recibir ${item.assetTag} de vuelta de ${item.assigneeName}.`}
          trigger={
            <Button variant="outline">
              <UndoIcon /> Devolver
            </Button>
          }
          action={unassignItemAction.bind(null, item.id)}
          submitLabel="Devolver equipo"
        >
          {(s) => (
            <>
              <Field label="Pasa a *" htmlFor="toStatus" error={s.fieldErrors?.toStatus}>
                <Select name="toStatus" defaultValue="IN_STORAGE">
                  <SelectTrigger id="toStatus" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(["IN_STORAGE", "IN_REPAIR", "RETIRED"] as const).map((st) => (
                      <SelectItem key={st} value={st}>
                        {STATUS_LABEL[st]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <LocationSelect
                locations={locations}
                label="Va a"
                noneLabel="Mantener la ubicación actual"
                hint="p. ej. la bodega a la que vuelve"
                error={s.fieldErrors?.locationId}
              />
              <DateField error={s.fieldErrors?.occurredAt} />
              <NotesField error={s.fieldErrors?.notes} placeholder="Motivo, condición al devolver…" />
            </>
          )}
        </ActionDialog>
      )}

      {!assigned && (
        <ActionDialog
          title="Mover equipo"
          description="Registre que este equipo se movió a otra ubicación."
          trigger={
            <Button variant="outline">
              <MapPinIcon /> Mover
            </Button>
          }
          action={moveItemAction.bind(null, item.id)}
          submitLabel="Mover equipo"
        >
          {(s) => (
            <>
              <Field label="A *" htmlFor="locationId" error={s.fieldErrors?.locationId}>
                <Select name="locationId">
                  <SelectTrigger id="locationId" className="w-full">
                    <SelectValue placeholder={locations.length ? "Elija una ubicación" : "No hay ubicaciones; agregue una en Configuración"} />
                  </SelectTrigger>
                  <SelectContent>
                    {locations
                      .filter((l) => l.id !== item.locationId)
                      .map((l) => (
                        <SelectItem key={l.id} value={l.id}>
                          {l.name}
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
      )}

      {attachTargets.length > 0 && !retired && (
        <ActionDialog
          title="Vincular a otro equipo"
          description="Úselo para un monitor, UPS, etc. que va con un PC. Toma el responsable, la ubicación y el estado del PC, y lo acompaña desde entonces."
          trigger={
            <Button variant="outline">
              <LinkIcon /> Vincular
            </Button>
          }
          action={attachItemAction.bind(null, item.id)}
          submitLabel="Vincular"
        >
          {(s) => (
            <>
              <Field label="Vincular a *" htmlFor="parentId" error={s.fieldErrors?.parentId}>
                <Select name="parentId">
                  <SelectTrigger id="parentId" className="w-full">
                    <SelectValue placeholder="Elija un equipo" />
                  </SelectTrigger>
                  <SelectContent>
                    {attachTargets.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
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
      )}

      <RepairNoteStatusEdit item={item} statusOptions={statusOptions} />

      {item.deletable && (
        <ConfirmAction
          title={`Delete ${item.assetTag}?`}
          description="Úselo solo para un equipo ingresado por error. Cuando un equipo tiene historial no se puede eliminar; dele de baja en su lugar."
          confirmLabel="Eliminar"
          action={() => deleteItemAction(item.id)}
          trigger={
            <Button variant="destructive" size="icon" aria-label="Eliminar equipo" title="Eliminar equipo">
              <Trash2Icon />
            </Button>
          }
        />
      )}
    </div>
  );
}

/** Actions available to every item, including attached ones. */
function RepairNoteStatusEdit({ item, statusOptions }: { item: ItemSummary; statusOptions: ItemStatus[] }) {
  const retired = item.status === "RETIRED";
  return (
    <>
      {!retired && (
        <ActionDialog
          title="Registrar reparación"
          description={item.status === "IN_REPAIR" ? "El equipo volverá a estar en uso (o en bodega si no está asignado)." : undefined}
          trigger={
            <Button variant="outline">
              <WrenchIcon /> Reparación
            </Button>
          }
          action={recordRepairAction.bind(null, item.id)}
          submitLabel="Registrar reparación"
        >
          {(s) => (
            <>
              <DateField error={s.fieldErrors?.occurredAt} />
              <NotesField label="Qué se reparó *" required error={s.fieldErrors?.notes} placeholder="Cambio de pantalla en el proveedor" />
              <Field label="Costo" htmlFor="cost" error={s.fieldErrors?.cost} hint="Déjelo vacío si fue gratis o por garantía">
                <Input id="cost" name="cost" inputMode="decimal" placeholder="149.00" />
              </Field>
              <Field label="Nueva condición" htmlFor="condition" error={s.fieldErrors?.condition} hint="Déjelo vacío para mantener las notas de condición actuales">
                <Input id="condition" name="condition" placeholder="Buena, 8/10" />
              </Field>
            </>
          )}
        </ActionDialog>
      )}

      <ActionDialog
        title="Agregar nota"
        trigger={
          <Button variant="outline">
            <StickyNoteIcon /> Nota
          </Button>
        }
        action={addNoteAction.bind(null, item.id)}
        submitLabel="Agregar nota"
      >
        {(s) => (
          <>
            <DateField error={s.fieldErrors?.occurredAt} />
            <NotesField label="Nota *" required error={s.fieldErrors?.notes} placeholder='p. ej. "pantalla no funciona", "bueno 7/10"' />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="setCondition" defaultChecked className="size-4 accent-primary" />
              Usar también como condición actual del equipo
            </label>
          </>
        )}
      </ActionDialog>

      {statusOptions.length > 0 && (
        <ActionDialog
          title="Cambiar estado"
          description={
            item.assigneeName
              ? `Pasarlo a bodega o darlo de baja también lo devuelve de ${item.assigneeName}. "En reparación" mantiene el responsable.`
              : '"En uso" requiere asignar el equipo a alguien.'
          }
          trigger={
            <Button variant="outline">
              <ArrowRightLeftIcon /> Estado
            </Button>
          }
          action={changeStatusAction.bind(null, item.id)}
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
                        {STATUS_LABEL[st]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <DateField error={s.fieldErrors?.occurredAt} />
              <NotesField error={s.fieldErrors?.notes} placeholder="Motivo" />
            </>
          )}
        </ActionDialog>
      )}

      <Button variant="outline" asChild>
        <Link href={`/items/${item.id}/edit`}>
          <PencilIcon /> Editar
        </Link>
      </Button>
    </>
  );
}
