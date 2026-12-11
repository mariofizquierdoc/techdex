"use server";

import { revalidatePath } from "next/cache";
import { runAction, type ActionState } from "@/lib/action";
import * as actas from "@/lib/actas";
import { AuthzError, requireAdmin } from "@/lib/authz";
import { db } from "@/lib/db";
import { DomainError } from "@/lib/inventory";
import { uploadedFile } from "@/lib/upload";
import { deliveryActaSchema, formToObject, returnActaSchema } from "@/lib/validation";

function revalidateActas() {
  // Actas show on item pages (main and linked items), person pages, the list and the dashboard.
  revalidatePath("/items", "layout");
  revalidatePath("/people", "layout");
  revalidatePath("/actas");
  revalidatePath("/");
}

export async function generateDeliveryActaAction(assignmentId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  let id: string | undefined;
  const state = await runAction(async () => {
    const user = await requireAdmin();
    const acta = await actas.createOrUpdateDelivery(assignmentId, deliveryActaSchema.parse(formToObject(formData)), user.id);
    id = acta.id;
  }, "Acta de entrega generada");
  if (state.ok) revalidateActas();
  return { ...state, id };
}

export async function generateReturnActaAction(assignmentId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  let id: string | undefined;
  const state = await runAction(async () => {
    const user = await requireAdmin();
    const acta = await actas.createOrUpdateReturn(assignmentId, returnActaSchema.parse(formToObject(formData)), user.id);
    id = acta.id;
  }, "Acta de devolución generada");
  if (state.ok) revalidateActas();
  return { ...state, id };
}

export async function uploadSignedActaAction(actaId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const state = await runAction(async () => {
    const user = await requireAdmin();
    await actas.attachSigned(actaId, await uploadedFile(formData, actas.MAX_SIGNED_BYTES), user.id);
  }, "Copia firmada guardada");
  if (state.ok) revalidateActas();
  return state;
}

export async function removeSignedActaAction(actaId: string): Promise<ActionState> {
  const state = await runAction(async () => {
    const user = await requireAdmin();
    await actas.removeSigned(actaId, user.id);
  }, "Copia firmada eliminada");
  if (state.ok) revalidateActas();
  return state;
}

type Loaded<T> = { data: T; signerJobTitle: string | null; error?: undefined } | { data?: undefined; error: string };

async function load<T>(fn: () => Promise<T>): Promise<Loaded<T>> {
  try {
    const user = await requireAdmin();
    const me = await db.user.findUnique({ where: { id: user.id }, select: { jobTitle: true } });
    return { data: await fn(), signerJobTitle: me?.jobTitle ?? null };
  } catch (e) {
    if (e instanceof DomainError || e instanceof AuthzError) return { error: e.message };
    throw e;
  }
}

/** Pre-fill for the generation dialogs (admin-only, like the dialogs). */
export async function deliveryDefaultsAction(assignmentId: string) {
  return load(() => actas.deliveryDefaults(assignmentId));
}

export async function returnDefaultsAction(assignmentId: string) {
  return load(() => actas.returnDefaults(assignmentId));
}
