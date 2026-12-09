"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/authz";
import { runAction, type ActionState } from "@/lib/action";
import * as services from "@/lib/services";
import {
  formToObject,
  serviceCostSchema,
  serviceEditSchema,
  serviceHolderSchema,
  serviceNoteSchema,
  serviceRenewSchema,
  serviceSchema,
  serviceStatusSchema,
} from "@/lib/validation";

function revalidateService(id: string) {
  revalidatePath("/services", "layout");
  revalidatePath("/people", "layout");
  revalidatePath("/");
  revalidatePath(`/services/${id}`);
}

export async function createServiceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  let id = "";
  const state = await runAction(async () => {
    const user = await requireAdmin();
    id = (await services.createService(serviceSchema.parse(formToObject(formData)), user.id)).id;
  });
  if (!state.ok) return state;
  revalidateService(id);
  redirect(`/services/${id}`);
}

export async function updateServiceAction(id: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const state = await runAction(async () => {
    await requireAdmin();
    await services.updateService(id, serviceEditSchema.parse(formToObject(formData)));
  });
  if (!state.ok) return state;
  revalidateService(id);
  redirect(`/services/${id}`);
}

export async function deleteServiceAction(id: string): Promise<ActionState> {
  const state = await runAction(async () => {
    await requireAdmin();
    await services.deleteService(id);
  }, "Servicio eliminado");
  if (!state.ok) return state;
  revalidateService(id);
  redirect("/services");
}

/** One action per event dialog; each validates its own form and records one event. */
function eventAction<T>(parse: (o: Record<string, string>) => T, run: (id: string, input: T, userId: string) => Promise<unknown>, message: string) {
  return async (id: string, _prev: ActionState, formData: FormData): Promise<ActionState> => {
    const state = await runAction(async () => {
      const user = await requireAdmin();
      await run(id, parse(formToObject(formData)), user.id);
    }, message);
    if (state.ok) revalidateService(id);
    return state;
  };
}

export async function changeHolderAction(id: string, prev: ActionState, formData: FormData) {
  return eventAction((o) => serviceHolderSchema.parse(o), services.changeServiceHolder, "Responsable actualizado")(id, prev, formData);
}
export async function changeCostAction(id: string, prev: ActionState, formData: FormData) {
  return eventAction((o) => serviceCostSchema.parse(o), services.changeServiceCost, "Precio actualizado")(id, prev, formData);
}
export async function renewServiceAction(id: string, prev: ActionState, formData: FormData) {
  return eventAction((o) => serviceRenewSchema.parse(o), services.renewService, "Renovación registrada")(id, prev, formData);
}
export async function changeServiceStatusAction(id: string, prev: ActionState, formData: FormData) {
  return eventAction((o) => serviceStatusSchema.parse(o), services.changeServiceStatus, "Estado actualizado")(id, prev, formData);
}
export async function addServiceNoteAction(id: string, prev: ActionState, formData: FormData) {
  return eventAction((o) => serviceNoteSchema.parse(o), services.addServiceNote, "Nota agregada")(id, prev, formData);
}
