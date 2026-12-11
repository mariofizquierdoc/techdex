"use client";

import * as React from "react";
import Link from "next/link";
import type { ActaType } from "@prisma/client";
import { DownloadIcon, EyeIcon, FileSignatureIcon, FileTextIcon, RefreshCwIcon, Trash2Icon, TriangleAlertIcon, UploadIcon } from "lucide-react";
import { toast } from "sonner";
import { ActionDialog } from "@/components/action-dialog";
import { ConfirmAction } from "@/components/confirm-button";
import { Field, FormError, SubmitButton, useFormAction } from "@/components/form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { ActionState } from "@/lib/action";
import type { ActaItemInfo } from "@/lib/actas";
import { formatDate, toDateInput } from "@/lib/format";
import {
  ACTA_ACCESSORIES,
  ACTA_ACCESSORY_LABEL,
  ACTA_CONDITIONS,
  ACTA_CONDITION_LABEL,
  ACTA_TYPE_LABEL,
  WORK_MODES,
  WORK_MODE_LABEL,
  type ActaCondition,
} from "@/lib/labels";
import {
  deliveryDefaultsAction,
  generateDeliveryActaAction,
  generateReturnActaAction,
  removeSignedActaAction,
  returnDefaultsAction,
  uploadSignedActaAction,
} from "./actions";

/** What the server passes about an acta. Dates as ISO strings. */
export type ActaRef = {
  id: string;
  type: ActaType;
  number: string;
  issuedAt: string;
  signedAt: string | null;
  assignmentId: string;
  /** A delivery acta can only be regenerated while its assignment is open. */
  assignmentOpen: boolean;
};

export function ActaStatusBadge({ signedAt }: { signedAt: string | null }) {
  return signedAt ? (
    <Badge variant="secondary" className="bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100">
      Firmada
    </Badge>
  ) : (
    <Badge variant="secondary" className="bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100">
      Pendiente de firma
    </Badge>
  );
}

const nativeSelect =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";
const checkboxClass = "size-4 accent-primary";

/** Starts the download of a freshly generated acta. */
function download(actaId: string) {
  window.location.href = `/actas/${actaId}/pdf`;
}

const itemLabel = (i: ActaItemInfo) => [i.category, i.brand, i.model].filter(Boolean).join(" ");

// ---------- Generation dialog ----------

type DeliveryData = NonNullable<Awaited<ReturnType<typeof deliveryDefaultsAction>>["data"]>;
type ReturnData = NonNullable<Awaited<ReturnType<typeof returnDefaultsAction>>["data"]>;

/**
 * Button + dialog that generates (or regenerates) the delivery or return acta of an assignment, then downloads it.
 * The pre-fill is loaded when the dialog opens.
 */
export function GenerateActaButton({
  assignmentId,
  type,
  regenerate = false,
  size = "sm",
  variant = "default",
}: {
  assignmentId: string;
  type: ActaType;
  regenerate?: boolean;
  size?: "sm" | "default";
  variant?: "default" | "outline" | "ghost";
}) {
  const [open, setOpen] = React.useState(false);
  const [loaded, setLoaded] = React.useState<
    { delivery?: DeliveryData; ret?: ReturnData; signerJobTitle: string | null } | { error: string } | null
  >(null);

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoaded(null);
    (async () => {
      const res = type === "DELIVERY" ? await deliveryDefaultsAction(assignmentId) : await returnDefaultsAction(assignmentId);
      if (cancelled) return;
      if (res.error !== undefined) setLoaded({ error: res.error });
      else if (type === "DELIVERY") setLoaded({ delivery: res.data as DeliveryData, signerJobTitle: res.signerJobTitle });
      else setLoaded({ ret: res.data as ReturnData, signerJobTitle: res.signerJobTitle });
    })().catch(() => !cancelled && setLoaded({ error: "No se pudo cargar la información del acta" }));
    return () => {
      cancelled = true;
    };
  }, [open, type, assignmentId]);

  const noun = type === "DELIVERY" ? "acta de entrega" : "acta de devolución";
  const label = regenerate ? "Regenerar" : `Generar ${noun}`;
  const done = (id: string) => {
    setOpen(false);
    download(id);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size={size} variant={variant}>
          {regenerate ? <RefreshCwIcon /> : <FileSignatureIcon />} {label}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {regenerate ? "Regenerar" : "Generar"} {noun}
          </DialogTitle>
          <DialogDescription>
            {regenerate
              ? "Se actualiza el contenido y se conserva el mismo número. Solo es posible mientras no se haya subido la copia firmada."
              : "Revise los datos; al guardar se descarga el PDF para imprimir y firmar."}
          </DialogDescription>
        </DialogHeader>
        {!loaded ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Cargando…</p>
        ) : "error" in loaded ? (
          <>
            <FormError message={loaded.error} />
            <DialogFooter>
              <Button variant="outline" onClick={() => setOpen(false)}>
                Cerrar
              </Button>
            </DialogFooter>
          </>
        ) : loaded.delivery ? (
          <DeliveryForm assignmentId={assignmentId} data={loaded.delivery} signerJobTitle={loaded.signerJobTitle} onDone={done} onCancel={() => setOpen(false)} />
        ) : loaded.ret ? (
          <ReturnForm assignmentId={assignmentId} data={loaded.ret} signerJobTitle={loaded.signerJobTitle} onDone={done} onCancel={() => setOpen(false)} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function useDoneOnOk(state: ActionState, onDone: (id: string) => void) {
  const ref = React.useRef(onDone);
  React.useEffect(() => {
    ref.current = onDone;
  });
  React.useEffect(() => {
    if (state.ok && state.id) {
      toast.success(state.message ?? "Acta generada");
      ref.current(state.id);
    }
  }, [state]);
}

function Warnings({ person, signerJobTitle, personId }: { person: { nationalId?: string }; signerJobTitle: string | null; personId?: string }) {
  const warnings: React.ReactNode[] = [];
  if (!person.nationalId)
    warnings.push(
      <span key="ci">
        La persona no tiene cédula registrada; se imprimirá una línea para escribirla a mano.
        {personId && (
          <>
            {" "}
            <Link href={`/people/${personId}`} className="underline">
              Ver persona
            </Link>
          </>
        )}
      </span>,
    );
  if (!signerJobTitle)
    warnings.push(
      <span key="cargo">
        Su usuario no tiene cargo; se imprimirá una línea en blanco.{" "}
        <Link href="/settings/users" className="underline">
          Configurar en Usuarios
        </Link>
      </span>,
    );
  if (!warnings.length) return null;
  return (
    <div className="grid gap-1 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
      {warnings.map((w, i) => (
        <p key={i} className="flex gap-2">
          <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" />
          {w}
        </p>
      ))}
    </div>
  );
}

function ConditionSelect({ value, onChange, id }: { value: ActaCondition; onChange: (v: ActaCondition) => void; id: string }) {
  return (
    <select id={id} className={nativeSelect} value={value} onChange={(e) => onChange(e.target.value as ActaCondition)}>
      {ACTA_CONDITIONS.map((c) => (
        <option key={c} value={c}>
          {ACTA_CONDITION_LABEL[c]}
        </option>
      ))}
    </select>
  );
}

/** Nuevo when bought within 30 days of the hand-over, otherwise Bueno. */
function defaultCondition(purchasedAt: Date | string | null, startedAt: Date | string): ActaCondition {
  if (!purchasedAt) return "BUENO";
  const days = (new Date(startedAt).getTime() - new Date(purchasedAt).getTime()) / 86_400_000;
  return days <= 30 ? "NUEVO" : "BUENO";
}

function DeliveryForm({
  assignmentId,
  data,
  signerJobTitle,
  onDone,
  onCancel,
}: {
  assignmentId: string;
  data: DeliveryData;
  signerJobTitle: string | null;
  onDone: (id: string) => void;
  onCancel: () => void;
}) {
  const prev = data.previous;
  const [rows, setRows] = React.useState(() =>
    data.items.map((i) => {
      const before = prev?.rows.find((r) => r.itemId === i.itemId);
      return {
        itemId: i.itemId,
        include: prev ? !!before : true,
        condition: before?.condition ?? defaultCondition(i.purchasedAt, data.startedAt),
        accessories: before?.accessories ?? "",
      };
    }),
  );
  const { state, onSubmit, pending } = useFormAction(generateDeliveryActaAction.bind(null, assignmentId), {} as ActionState);
  useDoneOnOk(state, onDone);
  const e = state.fieldErrors;
  const update = (idx: number, patch: Partial<(typeof rows)[number]>) => setRows((rs) => rs.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  const payload = JSON.stringify(rows.filter((r) => r.include).map(({ itemId, condition, accessories }) => ({ itemId, condition, accessories })));

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <Warnings person={data.person} signerJobTitle={signerJobTitle} />
      <p className="text-sm">
        Colaborador: <span className="font-medium">{data.person.name}</span>
        {data.person.jobTitle && <span className="text-muted-foreground"> · {data.person.jobTitle}</span>}
      </p>

      <div className="grid gap-2">
        <p className="text-sm font-medium">Equipos</p>
        <input type="hidden" name="rows" value={payload} />
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="w-0 p-2" />
                <th className="p-2">Equipo</th>
                <th className="w-32 p-2">Estado</th>
                <th className="p-2">Accesorios incluidos</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((item, idx) => {
                const main = idx === 0;
                return (
                  <tr key={item.itemId} className="border-t align-top">
                    <td className="p-2">
                      <input
                        type="checkbox"
                        className={checkboxClass}
                        checked={rows[idx].include}
                        disabled={main}
                        onChange={(ev) => update(idx, { include: ev.target.checked })}
                        aria-label={`Incluir ${item.assetTag}`}
                        title={main ? "El equipo principal siempre se incluye" : "Incluir en el acta"}
                      />
                    </td>
                    <td className="p-2">
                      <span className="font-mono text-xs font-medium">{item.assetTag}</span> {itemLabel(item)}
                      {item.serialNumber && <div className="text-xs text-muted-foreground">S/N {item.serialNumber}</div>}
                    </td>
                    <td className="p-2">
                      <ConditionSelect id={`cond-${idx}`} value={rows[idx].condition} onChange={(v) => update(idx, { condition: v })} />
                    </td>
                    <td className="p-2">
                      <Input
                        value={rows[idx].accessories}
                        onChange={(ev) => update(idx, { accessories: ev.target.value })}
                        placeholder={main ? "Cargador, funda" : "Cable HDMI, cable de poder"}
                        maxLength={200}
                        aria-label={`Accesorios de ${item.assetTag}`}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {e?.rows && <p className="text-xs text-destructive">{e.rows.join(" ")}</p>}
      </div>

      <div className="grid gap-2">
        <p className="text-sm font-medium">Accesorios entregados</p>
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {ACTA_ACCESSORIES.map((a) => (
            <label key={a} className="flex items-center gap-2">
              <input type="checkbox" name={a} className={checkboxClass} defaultChecked={prev?.accessories[a] ?? false} />
              {ACTA_ACCESSORY_LABEL[a]}
            </label>
          ))}
        </div>
        <Input name="otherAccessories" placeholder="Otros accesorios" defaultValue={prev?.otherAccessories ?? ""} maxLength={200} aria-label="Otros accesorios" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Fecha de entrega *" htmlFor="issuedAt" error={e?.issuedAt}>
          <Input id="issuedAt" name="issuedAt" type="date" required defaultValue={toDateInput(prev?.issuedAt ?? data.startedAt)} />
        </Field>
        <Field label="Modalidad de trabajo" htmlFor="workMode" error={e?.workMode}>
          <select id="workMode" name="workMode" className={nativeSelect} defaultValue={prev?.workMode ?? ""}>
            <option value="">Sin especificar (casillas en blanco)</option>
            {WORK_MODES.map((m) => (
              <option key={m} value={m}>
                {WORK_MODE_LABEL[m]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Observaciones (rayones, golpes, defectos existentes)" htmlFor="observations" error={e?.observations} hint="Vacío imprime «Ninguna».">
        <Textarea id="observations" name="observations" rows={2} maxLength={1000} defaultValue={prev?.observations ?? ""} />
      </Field>

      <FormError message={state.error} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancelar
        </Button>
        <SubmitButton pending={pending}>
          <DownloadIcon /> Guardar y descargar
        </SubmitButton>
      </DialogFooter>
    </form>
  );
}

function ReturnForm({
  assignmentId,
  data,
  signerJobTitle,
  onDone,
  onCancel,
}: {
  assignmentId: string;
  data: ReturnData;
  signerJobTitle: string | null;
  onDone: (id: string) => void;
  onCancel: () => void;
}) {
  const prev = data.previous;
  const [rows, setRows] = React.useState(() =>
    data.items.map((i) => {
      const before = prev?.rows.find((r) => r.itemId === i.itemId);
      return {
        itemId: i.itemId,
        returned: before?.returned ?? true,
        condition: before?.condition ?? i.deliveredCondition ?? ("BUENO" as ActaCondition),
        notes: before?.notes ?? "",
      };
    }),
  );
  const { state, onSubmit, pending } = useFormAction(generateReturnActaAction.bind(null, assignmentId), {} as ActionState);
  useDoneOnOk(state, onDone);
  const e = state.fieldErrors;
  const update = (idx: number, patch: Partial<(typeof rows)[number]>) => setRows((rs) => rs.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  const payload = JSON.stringify(rows.map((r) => ({ ...r, condition: r.returned ? r.condition : undefined })));

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <Warnings person={data.person} signerJobTitle={signerJobTitle} />
      <p className="text-sm">
        Colaborador: <span className="font-medium">{data.person.name}</span>
        <span className="text-muted-foreground">
          {" "}
          · {data.deliveryNumber ? `Acta de entrega ${data.deliveryNumber}` : "Sin acta de entrega registrada"}
        </span>
      </p>

      <div className="grid gap-2">
        <input type="hidden" name="rows" value={payload} />
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="p-2">Equipo</th>
                <th className="w-20 p-2">Devuelto</th>
                <th className="w-32 p-2">Estado</th>
                <th className="p-2">Observaciones</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((item, idx) => (
                <tr key={item.itemId} className="border-t align-top">
                  <td className="p-2">
                    <span className="font-mono text-xs font-medium">{item.assetTag}</span> {itemLabel(item)}
                    {item.accessories && <div className="text-xs text-muted-foreground">Con: {item.accessories}</div>}
                  </td>
                  <td className="p-2">
                    <input
                      type="checkbox"
                      className={checkboxClass}
                      checked={rows[idx].returned}
                      onChange={(ev) => update(idx, { returned: ev.target.checked })}
                      aria-label={`${item.assetTag} devuelto`}
                    />
                  </td>
                  <td className="p-2">
                    {rows[idx].returned ? (
                      <ConditionSelect id={`rcond-${idx}`} value={rows[idx].condition} onChange={(v) => update(idx, { condition: v })} />
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="p-2">
                    <Input
                      value={rows[idx].notes}
                      onChange={(ev) => update(idx, { notes: ev.target.value })}
                      placeholder={rows[idx].returned ? "Sin novedad" : "Motivo"}
                      maxLength={300}
                      aria-label={`Observaciones de ${item.assetTag}`}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {e?.rows && <p className="text-xs text-destructive">{e.rows.join(" ")}</p>}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Fecha de devolución *" htmlFor="issuedAt" error={e?.issuedAt}>
          <Input id="issuedAt" name="issuedAt" type="date" required defaultValue={toDateInput(prev?.issuedAt ?? data.endedAt ?? new Date())} />
        </Field>
      </div>
      <Field label="Observaciones generales" htmlFor="observations" error={e?.observations} hint="Vacío imprime «Ninguna».">
        <Textarea id="observations" name="observations" rows={2} maxLength={1000} defaultValue={prev?.observations ?? ""} />
      </Field>

      <FormError message={state.error} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancelar
        </Button>
        <SubmitButton pending={pending}>
          <DownloadIcon /> Guardar y descargar
        </SubmitButton>
      </DialogFooter>
    </form>
  );
}

// ---------- Signed copy ----------

function UploadSignedDialog({ acta }: { acta: ActaRef }) {
  return (
    <ActionDialog
      title={`${acta.signedAt ? "Reemplazar" : "Subir"} copia firmada · ${acta.number}`}
      description="El acta escaneada con las firmas de ambas partes: PDF, JPG o PNG, hasta 10 MB."
      trigger={
        <Button size="sm" variant={acta.signedAt ? "ghost" : "default"}>
          <UploadIcon /> {acta.signedAt ? "Reemplazar firmada" : "Subir acta firmada"}
        </Button>
      }
      action={uploadSignedActaAction.bind(null, acta.id)}
      submitLabel={acta.signedAt ? "Reemplazar" : "Subir"}
    >
      {(s) => (
        <>
          <Field label="Archivo *" htmlFor="file" error={s.fieldErrors?.file}>
            <Input id="file" name="file" type="file" accept="application/pdf,image/jpeg,image/png" required />
          </Field>
          {acta.signedAt && <p className="text-sm text-muted-foreground">La copia actual se reemplaza y no se puede recuperar.</p>}
        </>
      )}
    </ActionDialog>
  );
}

/** Status and every action on one acta: download to sign, upload / view / download the signed copy, regenerate. */
export function ActaLinks({ acta, isAdmin, compact = false }: { acta: ActaRef; isAdmin: boolean; compact?: boolean }) {
  const canRegenerate = isAdmin && !acta.signedAt && (acta.type === "RETURN" || acta.assignmentOpen);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {!compact && <ActaStatusBadge signedAt={acta.signedAt} />}
      {acta.signedAt ? (
        <>
          <Button asChild size="sm" variant="outline">
            <a href={`/actas/${acta.id}/firmada`} target="_blank" rel="noopener">
              <EyeIcon /> Ver firmada
            </a>
          </Button>
          <Button asChild size="sm" variant="ghost">
            <a href={`/actas/${acta.id}/firmada?download=1`}>
              <DownloadIcon /> Descargar firmada
            </a>
          </Button>
          <Button asChild size="sm" variant="ghost">
            <a href={`/actas/${acta.id}/pdf`} title="El acta sin firmas, tal como se generó">
              <FileTextIcon /> Original
            </a>
          </Button>
        </>
      ) : (
        <Button asChild size="sm" variant="outline">
          <a href={`/actas/${acta.id}/pdf`}>
            <DownloadIcon /> Descargar para firmar
          </a>
        </Button>
      )}
      {isAdmin && <UploadSignedDialog acta={acta} />}
      {isAdmin && acta.signedAt && (
        <ConfirmAction
          title={`¿Quitar la copia firmada de ${acta.number}?`}
          description="Se elimina el archivo subido y el acta vuelve a quedar pendiente de firma."
          confirmLabel="Quitar"
          action={() => removeSignedActaAction(acta.id)}
          trigger={
            <Button size="icon-sm" variant="ghost" aria-label="Quitar copia firmada" title="Quitar copia firmada">
              <Trash2Icon />
            </Button>
          }
        />
      )}
      {canRegenerate && <GenerateActaButton assignmentId={acta.assignmentId} type={acta.type} regenerate variant="ghost" />}
    </div>
  );
}

/** A one-line summary: "Entrega EQ-2026-0001 · 25 nov 2026". */
export function ActaTitle({ acta }: { acta: ActaRef }) {
  return (
    <span>
      {ACTA_TYPE_LABEL[acta.type]} <span className="font-mono font-medium">{acta.number}</span>
      <span className="text-muted-foreground"> · {formatDate(acta.issuedAt)}</span>
    </span>
  );
}
