import { redirect } from "next/navigation";
import { requireUser } from "@/lib/authz";
import { db } from "@/lib/db";
import { toDateInput } from "@/lib/format";
import { locationLabel, locationWithBranch } from "@/lib/labels";
import { createItemAction } from "../actions";
import { ItemForm } from "../item-form";

export const metadata = { title: "Nuevo equipo" };

export default async function NewItemPage() {
  const user = await requireUser();
  if (user.role !== "ADMIN") redirect("/items");
  const [categories, locations, contracts] = await Promise.all([
    db.category.findMany({ orderBy: { name: "asc" } }),
    db.location.findMany({ ...locationWithBranch, orderBy: [{ branch: { name: "asc" } }, { name: "asc" }] }),
    db.service.findMany({
      where: { parentId: null, status: { not: "CANCELLED" } },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);

  return (
    <div className="mx-auto grid max-w-3xl gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">Nuevo equipo</h1>
      <ItemForm
        action={createItemAction}
        categories={categories}
        locations={locations.map((l) => ({ id: l.id, name: locationLabel(l)! }))}
        contracts={contracts}
        defaults={{ purchasedAt: toDateInput(new Date()) }}
        cancelHref="/items"
      />
    </div>
  );
}
