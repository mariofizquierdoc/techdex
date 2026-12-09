"use server";

import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { AuthzError, requireAdmin } from "@/lib/authz";
import { runAction, type ActionState } from "@/lib/action";
import { db } from "@/lib/db";
import { DomainError, deleteBranch, deleteCategory, deleteDepartment, deleteLocation } from "@/lib/inventory";
import { ROLES } from "@/lib/labels";
import { deleteVendor } from "@/lib/services";
import { categorySchema, formToObject, locationSchema, namedSchema, passwordSchema, userSchema } from "@/lib/validation";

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
  }, categoryId ? "Category updated" : "Category added");
  if (state.ok) revalidatePath("/", "layout");
  return state;
}

export async function deleteCategoryAction(categoryId: string): Promise<ActionState> {
  const state = await runAction(async () => {
    await requireAdmin();
    await deleteCategory(categoryId);
  }, "Category deleted");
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
  }, locationId ? "Location updated" : "Location added");
  if (state.ok) revalidatePath("/", "layout");
  return state;
}

export async function deleteLocationAction(locationId: string): Promise<ActionState> {
  const state = await runAction(async () => {
    await requireAdmin();
    await deleteLocation(locationId);
  }, "Location deleted");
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
  }, branchId ? "Branch renamed" : "Branch added");
  if (state.ok) revalidatePath("/", "layout");
  return state;
}

export async function deleteBranchAction(branchId: string): Promise<ActionState> {
  const state = await runAction(async () => {
    await requireAdmin();
    await deleteBranch(branchId);
  }, "Branch deleted");
  if (state.ok) revalidatePath("/", "layout");
  return state;
}

export async function saveDepartmentAction(departmentId: string | null, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const state = await runAction(async () => {
    await requireAdmin();
    const data = namedSchema.parse(formToObject(formData));
    if (departmentId) await db.department.update({ where: { id: departmentId }, data });
    else await db.department.create({ data });
  }, departmentId ? "Department renamed" : "Department added");
  if (state.ok) revalidatePath("/", "layout");
  return state;
}

export async function deleteDepartmentAction(departmentId: string): Promise<ActionState> {
  const state = await runAction(async () => {
    await requireAdmin();
    await deleteDepartment(departmentId);
  }, "Department deleted");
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
  }, vendorId ? "Vendor renamed" : "Vendor added");
  if (state.ok) revalidatePath("/", "layout");
  return state;
}

export async function deleteVendorAction(vendorId: string): Promise<ActionState> {
  const state = await runAction(async () => {
    await requireAdmin();
    await deleteVendor(vendorId);
  }, "Vendor deleted");
  if (state.ok) revalidatePath("/", "layout");
  return state;
}

// ---------- Users ----------

async function assertNotLastAdmin(userId: string) {
  const target = await db.user.findUnique({ where: { id: userId } });
  if (target?.role === "ADMIN" && (await db.user.count({ where: { role: "ADMIN" } })) <= 1) {
    throw new DomainError("There must be at least one admin");
  }
}

export async function createUserAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const state = await runAction(async () => {
    await requireAdmin();
    const { password, ...data } = userSchema.parse(formToObject(formData));
    await db.user.create({ data: { ...data, passwordHash: await bcrypt.hash(password, 10) } });
  }, "User created");
  if (state.ok) revalidatePath("/settings/users");
  return state;
}

export async function setUserRoleAction(userId: string, role: string): Promise<ActionState> {
  const state = await runAction(async () => {
    await requireAdmin();
    const parsed = z.enum(ROLES).parse(role);
    if (parsed !== "ADMIN") await assertNotLastAdmin(userId);
    await db.user.update({ where: { id: userId }, data: { role: parsed } });
  }, "Role updated");
  if (state.ok) revalidatePath("/settings/users");
  return state;
}

export async function resetPasswordAction(userId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    await requireAdmin();
    const { password } = passwordSchema.parse(formToObject(formData));
    await db.user.update({ where: { id: userId }, data: { passwordHash: await bcrypt.hash(password, 10) } });
  }, "Password reset");
}

export async function deleteUserAction(userId: string): Promise<ActionState> {
  const state = await runAction(async () => {
    const me = await requireAdmin();
    if (me.id === userId) throw new AuthzError("You can't delete your own account");
    await assertNotLastAdmin(userId);
    const authored = await db.itemEvent.count({ where: { createdById: userId } });
    if (authored > 0) {
      throw new DomainError("This user recorded history events and can't be deleted. Change their role to Viewer instead.");
    }
    await db.user.delete({ where: { id: userId } });
  }, "User deleted");
  if (state.ok) revalidatePath("/settings/users");
  return state;
}
