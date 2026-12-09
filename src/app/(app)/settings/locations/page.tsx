import { redirect } from "next/navigation";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireUser } from "@/lib/authz";
import { db } from "@/lib/db";
import { DeleteLocationButton, LocationDialog } from "./location-controls";

export const metadata = { title: "Ubicaciones" };

export default async function LocationsPage() {
  const user = await requireUser();
  if (user.role !== "ADMIN") redirect("/");
  const [locations, branches] = await Promise.all([
    db.location.findMany({
      orderBy: [{ branch: { name: "asc" } }, { name: "asc" }],
      include: { branch: true, _count: { select: { items: true, assignments: true, events: true } } },
    }),
    db.branch.findMany({ orderBy: { name: "asc" } }),
  ]);
  const branchOptions = branches.map((b) => ({ id: b.id, name: b.name }));

  return (
    <div className="mx-auto grid max-w-2xl gap-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Ubicaciones</h1>
          <p className="text-sm text-muted-foreground">Oficinas, pisos y bodegas donde pueden estar los equipos.</p>
        </div>
        <LocationDialog branches={branchOptions} />
      </div>
      <div className="rounded-xl border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Sucursal</TableHead>
              <TableHead>Nombre</TableHead>
              <TableHead className="text-right">Equipos aquí</TableHead>
              <TableHead className="w-0" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {locations.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="h-24 text-center text-muted-foreground">
                  Aún no hay ubicaciones.
                </TableCell>
              </TableRow>
            )}
            {locations.map((l) => {
              const used = l._count.items + l._count.assignments + l._count.events > 0;
              return (
                <TableRow key={l.id}>
                  <TableCell>{l.branch.name}</TableCell>
                  <TableCell className="font-medium">{l.name}</TableCell>
                  <TableCell className="text-right tabular-nums">{l._count.items}</TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <LocationDialog location={{ id: l.id, name: l.name, branchId: l.branchId }} branches={branchOptions} />
                      <DeleteLocationButton location={{ id: l.id, name: l.name, branchId: l.branchId }} disabled={used} />
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
