import { redirect } from "next/navigation";
import { NamedList } from "@/components/named-list";
import { requireUser } from "@/lib/authz";
import { db } from "@/lib/db";
import { deleteVendorAction, saveVendorAction } from "../actions";

export const metadata = { title: "Proveedores" };

export default async function VendorsPage() {
  const user = await requireUser();
  if (user.role !== "ADMIN") redirect("/");
  const vendors = await db.vendor.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { services: true } } } });

  return (
    <div className="mx-auto grid max-w-2xl gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Proveedores</h1>
        <p className="text-sm text-muted-foreground">Operadoras y proveedores: Claro, Movistar, CNT, hosting, emisores de certificados…</p>
      </div>
      <NamedList
        noun="proveedor"
        gender="m"
        countLabel="Servicios"
        rows={vendors.map((v) => ({ id: v.id, name: v.name, count: v._count.services, inUse: v._count.services > 0 }))}
        saveAction={saveVendorAction}
        deleteAction={deleteVendorAction}
      />
    </div>
  );
}
