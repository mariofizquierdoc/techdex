import Link from "next/link";
import { PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/authz";
import { db } from "@/lib/db";
import { monthlyCents, renewalState } from "@/lib/services";
import { ServicesTable, type ServiceRow } from "./services-table";

export const metadata = { title: "Servicios" };

export default async function ServicesPage() {
  const user = await requireUser();
  const [services, branches, vendors] = await Promise.all([
    db.service.findMany({
      orderBy: [{ type: "asc" }, { name: "asc" }],
      include: { vendor: true, parent: { select: { name: true } }, person: true, department: true, branch: true },
    }),
    db.branch.findMany({ orderBy: { name: "asc" } }),
    db.vendor.findMany({ orderBy: { name: "asc" } }),
  ]);

  const rows: ServiceRow[] = services.map((s) => ({
    id: s.id,
    type: s.type,
    name: s.name,
    identifier: s.identifier,
    contract: s.parent?.name ?? null,
    vendor: s.vendor?.name ?? null,
    holder: s.person?.name ?? s.department?.name ?? null,
    branch: s.branch?.name ?? null,
    monthlyCents: monthlyCents(s),
    renewsAt: s.renewsAt?.toISOString() ?? null,
    renewal: renewalState(s.renewsAt),
    status: s.status,
  }));

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Servicios</h1>
          <p className="text-sm text-muted-foreground">Líneas telefónicas, contratos, enlaces de internet, licencias, dominios y certificados.</p>
        </div>
        {user.role === "ADMIN" && (
          <Button asChild>
            <Link href="/services/new">
              <PlusIcon /> Nuevo servicio
            </Link>
          </Button>
        )}
      </div>
      <ServicesTable rows={rows} branches={branches.map((b) => b.name)} vendors={vendors.map((v) => v.name)} />
    </div>
  );
}
