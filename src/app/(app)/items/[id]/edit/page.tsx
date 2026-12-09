import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/authz";
import { db } from "@/lib/db";
import { toDateInput } from "@/lib/format";
import { specsEntries } from "@/lib/specs";
import { updateItemAction } from "../../actions";
import { ItemForm } from "../../item-form";

export const metadata = { title: "Editar equipo" };

export default async function EditItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  if (user.role !== "ADMIN") redirect(`/items/${id}`);

  const [item, categories, contracts] = await Promise.all([
    db.item.findUnique({ where: { id } }),
    db.category.findMany({ orderBy: { name: "asc" } }),
    db.service.findMany({
    where: { parentId: null, status: { not: "CANCELLED" } },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  }),
  ]);
  if (!item) notFound();

  return (
    <div className="mx-auto grid max-w-3xl gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">Editar {item.assetTag}</h1>
      <ItemForm
        isEdit
        action={updateItemAction.bind(null, item.id)}
        categories={categories}
        locations={[]}
        contracts={contracts}
        cancelHref={`/items/${item.id}`}
        defaults={{
          assetTag: item.assetTag,
          serialNumber: item.serialNumber ?? "",
          categoryId: item.categoryId,
          brand: item.brand ?? "",
          model: item.model ?? "",
          description: item.description,
          specs: specsEntries(item.specs),
          invoiceNumber: item.invoiceNumber ?? "",
          warrantyExpiresAt: toDateInput(item.warrantyExpiresAt),
          ownership: item.ownership,
          contractId: item.contractId ?? "",
          purchasePrice: item.purchasePriceCents != null ? (item.purchasePriceCents / 100).toFixed(2) : "",
          purchasedAt: toDateInput(item.purchasedAt),
        }}
      />
    </div>
  );
}
