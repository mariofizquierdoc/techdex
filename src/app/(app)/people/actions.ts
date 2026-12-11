"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/authz";
import { runAction, type ActionState } from "@/lib/action";
import { db } from "@/lib/db";
import { setPersonActive } from "@/lib/inventory";
import { formToObject, personSchema } from "@/lib/validation";

export async function savePersonAction(
  personId: string | null,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const state = await runAction(
    async () => {
      await requireAdmin();
      const parsed = personSchema.parse(formToObject(formData));
      // Empty optional fields clear the stored value.
      const data = {
        ...parsed,
        jobTitle: parsed.jobTitle ?? null,
        nationalId: parsed.nationalId ?? null,
        departmentId: parsed.departmentId ?? null,
        branchId: parsed.branchId ?? null,
      };
      if (personId) await db.person.update({ where: { id: personId }, data });
      else await db.person.create({ data });
    },
    personId ? "Persona actualizada" : "Persona agregada",
  );
  if (state.ok) {
    revalidatePath("/people", "layout");
    revalidatePath("/items", "layout");
  }
  return state;
}

export async function setPersonActiveAction(personId: string, active: boolean): Promise<ActionState> {
  const state = await runAction(
    async () => {
      await requireAdmin();
      await setPersonActive(personId, active);
    },
    active ? "Persona reactivada" : "Persona desactivada",
  );
  if (state.ok) revalidatePath("/people", "layout");
  return state;
}
