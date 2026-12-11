"use server";

import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { AuthzError, requireAdmin } from "@/lib/authz";
import { runAction, type ActionState } from "@/lib/action";
import { db } from "@/lib/db";
import { MAX_LETTERHEAD_BYTES, removeLetterhead, setLetterhead } from "@/lib/actas";
import { DomainError, deleteBranch, deleteCategory, deleteDepartment, deleteLocation } from "@/lib/inventory";
import { ROLES } from "@/lib/labels";
import { deleteVendor } from "@/lib/services";
import { uploadedFile } from "@/lib/upload";
import {
  categorySchema,
  companySchema,
  formToObject,
  locationSchema,
  namedSchema,
  passwordSchema,
  userJobTitleSchema,
  userSchema,
} from "@/lib/validation";

// ---------- Categories ----------

export async function saveCategoryAction(
  categoryId: string | null,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const state = await runAction(async () => {
    await requireAdmin();
    const data = categorySchema.parse(formToObject(formData));
    if (categoryId) await db.category.update({ where: { id: categoryId }, data });
    else await db.category.create({ data });
  }, categoryId ? "Categoría actualizada" : "Categoría agregada");
  if (state.ok) revalidatePath("/", "layout");
  return state;
}

export async function deleteCategoryAction(categoryId: string): Promise<ActionState> {
  const state = await runAction(async () => {
    await requireAdmin();
    await deleteCategory(categoryId);
  }, "Categoría eliminada");
  if (state.ok) revalidatePath("/", "layout");
  return state;
}

// ---------- Locations ----------

export async function saveLocationAction(
  locationId: string | null,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const state = await runAction(async () => {
    await requireAdmin();
    const data = locationSchema.parse(formToObject(formData));
    if (locationId) await db.location.update({ where: { id: locationId }, data });
    else await db.location.create({ data });
  }, locationId ? "Ubicación actualizada" : "Ubicación agregada");
  if (state.ok) revalidatePath("/", "layout");
  return state;
}

export async function deleteLocationAction(locationId: string): Promise<ActionState> {
  const state = await runAction(async () => {
    await requireAdmin();
    await deleteLocation(locationId);
  }, "Ubicación eliminada");
  if (state.ok) revalidatePath("/", "layout");
  return state;
}

// ---------- Branches & departments ----------

export async function saveBranchAction(branchId: string | null, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const state = await runAction(async () => {
    await requireAdmin();
    const data = namedSchema.parse(formToObject(formData));
    if (branchId) await db.branch.update({ where: { id: branchId }, data });
    else await db.branch.create({ data });
  }, branchId ? "Sucursal renombrada" : "Sucursal agregada");
  if (state.ok) revalidatePath("/", "layout");
  return state;
}

export async function deleteBranchAction(branchId: string): Promise<ActionState> {
  const state = await runAction(async () => {
    await requireAdmin();
    await deleteBranch(branchId);
  }, "Sucursal eliminada");
  if (state.ok) revalidatePath("/", "layout");
  return state;
}

export async function saveDepartmentAction(departmentId: string | null, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const state = await runAction(async () => {
    await requireAdmin();
    const data = namedSchema.parse(formToObject(formData));
    if (departmentId) await db.department.update({ where: { id: departmentId }, data });
    else await db.department.create({ data });
  }, departmentId ? "Departamento renombrado" : "Departamento agregado");
  if (state.ok) revalidatePath("/", "layout");
  return state;
}

export async function deleteDepartmentAction(departmentId: string): Promise<ActionState> {
  const state = await runAction(async () => {
    await requireAdmin();
    await deleteDepartment(departmentId);
  }, "Departamento eliminado");
  if (state.ok) revalidatePath("/", "layout");
  return state;
}

// ---------- Vendors ----------

export async function saveVendorAction(vendorId: string | null, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const state = await runAction(async () => {
    await requireAdmin();
    const data = namedSchema.parse(formToObject(formData));
    if (vendorId) await db.vendor.update({ where: { id: vendorId }, data });
    else await db.vendor.create({ data });
  }, vendorId ? "Proveedor renombrado" : "Proveedor agregado");
  if (state.ok) revalidatePath("/", "layout");
  return state;
}

export async function deleteVendorAction(vendorId: string): Promise<ActionState> {
  const state = await runAction(async () => {
    await requireAdmin();
    await deleteVendor(vendorId);
  }, "Proveedor eliminado");
  if (state.ok) revalidatePath("/", "layout");
  return state;
}

// ---------- Users ----------

async function assertNotLastAdmin(userId: string) {
  const target = await db.user.findUnique({ where: { id: userId } });
  if (target?.role === "ADMIN" && (await db.user.count({ where: { role: "ADMIN" } })) <= 1) {
    throw new DomainError("Debe haber al menos un administrador");
  }
}

export async function createUserAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const state = await runAction(async () => {
    await requireAdmin();
    const { password, ...data } = userSchema.parse(formToObject(formData));
    await db.user.create({ data: { ...data, passwordHash: await bcrypt.hash(password, 10) } });
  }, "Usuario creado");
  if (state.ok) revalidatePath("/settings/users");
  return state;
}

export async function setUserRoleAction(userId: string, role: string): Promise<ActionState> {
  const state = await runAction(async () => {
    await requireAdmin();
    const parsed = z.enum(ROLES).parse(role);
    if (parsed !== "ADMIN") await assertNotLastAdmin(userId);
    await db.user.update({ where: { id: userId }, data: { role: parsed } });
  }, "Rol actualizado");
  if (state.ok) revalidatePath("/settings/users");
  return state;
}

export async function setUserJobTitleAction(userId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const state = await runAction(async () => {
    await requireAdmin();
    const { jobTitle } = userJobTitleSchema.parse(formToObject(formData));
    await db.user.update({ where: { id: userId }, data: { jobTitle: jobTitle ?? null } });
  }, "Cargo actualizado");
  if (state.ok) revalidatePath("/settings/users");
  return state;
}

export async function resetPasswordAction(userId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    await requireAdmin();
    const { password } = passwordSchema.parse(formToObject(formData));
    await db.user.update({ where: { id: userId }, data: { passwordHash: await bcrypt.hash(password, 10) } });
  }, "Contraseña restablecida");
}

export async function deleteUserAction(userId: string): Promise<ActionState> {
  const state = await runAction(async () => {
    const me = await requireAdmin();
    if (me.id === userId) throw new AuthzError("No puede eliminar su propia cuenta");
    await assertNotLastAdmin(userId);
    const authored =
      (await db.itemEvent.count({ where: { createdById: userId } })) +
      (await db.serviceEvent.count({ where: { createdById: userId } })) +
      (await db.acta.count({ where: { OR: [{ createdById: userId }, { signedById: userId }] } }));
    if (authored > 0) {
      throw new DomainError("Este usuario registró eventos en el historial y no se puede eliminar. Cámbiele el rol a Lector en su lugar.");
    }
    await db.user.delete({ where: { id: userId } });
  }, "Usuario eliminado");
  if (state.ok) revalidatePath("/settings/users");
  return state;
}

// ---------- Company (printed on actas) ----------

export async function saveCompanyAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const state = await runAction(async () => {
    await requireAdmin();
    const parsed = companySchema.parse(formToObject(formData));
    const data = {
      legalName: parsed.legalName,
      ruc: parsed.ruc ?? null,
      address: parsed.address ?? null,
      city: parsed.city ?? null,
      itContact: parsed.itContact ?? null,
    };
    await db.companySettings.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
  }, "Datos de la empresa guardados");
  if (state.ok) revalidatePath("/settings/company");
  return state;
}

export async function uploadLetterheadAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const state = await runAction(async () => {
    await requireAdmin();
    await setLetterhead((await uploadedFile(formData, MAX_LETTERHEAD_BYTES)).bytes);
  }, "Membrete actualizado");
  if (state.ok) revalidatePath("/settings/company");
  return state;
}

export async function removeLetterheadAction(): Promise<ActionState> {
  const state = await runAction(async () => {
    await requireAdmin();
    await removeLetterhead();
  }, "Membrete eliminado");
  if (state.ok) revalidatePath("/settings/company");
  return state;
}
