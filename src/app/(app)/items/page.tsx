import Link from "next/link";
import { PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/authz";
import { db } from "@/lib/db";
import { specsText } from "@/lib/specs";
import { ItemsTable, type ItemRow } from "./items-table";

export const metadata = { title: "Items" };

export default async function ItemsPage() {
  const user = await requireUser();
  const [items, categories, locations] = await Promise.all([
    db.item.findMany({
      orderBy: { assetTag: "asc" },
      include: {
        category: true,
        location: true,
        assignments: { where: { endedAt: null }, include: { person: true } },
        events: { orderBy: { occurredAt: "desc" }, take: 1, select: { occurredAt: true, type: true } },
      },
    }),
    db.category.findMany({ orderBy: { name: "asc" } }),
    db.location.findMany({ orderBy: { name: "asc" } }),
  ]);

  const rows: ItemRow[] = items.map((i) => {
    const current = i.assignments[0];
    return {
      id: i.id,
      assetTag: i.assetTag,
      serialNumber: i.serialNumber,
      category: i.category.name,
      brandModel: [i.brand, i.model].filter(Boolean).join(" "),
      description: i.description,
      assignee: current?.person.name ?? null,
      jobTitle: current?.jobTitle ?? null,
      location: i.location?.name ?? null,
      status: i.status,
      condition: i.condition,
      specs: specsText(i.specs),
      warrantyExpiresAt: i.warrantyExpiresAt?.toISOString() ?? null,
      lastEventAt: i.events[0]?.occurredAt.toISOString() ?? null,
      lastEventType: i.events[0]?.type ?? null,
    };
  });

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Items</h1>
          <p className="text-sm text-muted-foreground">{items.length} items in inventory</p>
        </div>
        {user.role === "ADMIN" && (
          <Button asChild>
            <Link href="/items/new">
              <PlusIcon /> New item
            </Link>
          </Button>
        )}
      </div>
      <ItemsTable rows={rows} categories={categories.map((c) => c.name)} locations={locations.map((l) => l.name)} />
    </div>
  );
}
