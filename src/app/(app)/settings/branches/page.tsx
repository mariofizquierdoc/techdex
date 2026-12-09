import { redirect } from "next/navigation";
import { NamedList } from "@/components/named-list";
import { requireUser } from "@/lib/authz";
import { db } from "@/lib/db";
import { deleteBranchAction, saveBranchAction } from "../actions";

export const metadata = { title: "Sucursales" };

export default async function BranchesPage() {
  const user = await requireUser();
  if (user.role !== "ADMIN") redirect("/");
  const branches = await db.branch.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { locations: true, people: true } } },
  });

  return (
    <div className="mx-auto grid max-w-2xl gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Sucursales</h1>
        <p className="text-sm text-muted-foreground">Sedes de la empresa. Cada ubicación pertenece a una sucursal.</p>
      </div>
      <NamedList
        noun="sucursal"
        gender="f"
        countLabel="Ubicaciones"
        rows={branches.map((b) => ({
          id: b.id,
          name: b.name,
          count: b._count.locations,
          inUse: b._count.locations + b._count.people > 0,
        }))}
        saveAction={saveBranchAction}
        deleteAction={deleteBranchAction}
      />
    </div>
  );
}
