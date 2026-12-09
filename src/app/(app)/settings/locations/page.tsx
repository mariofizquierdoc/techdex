import { redirect } from "next/navigation";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireUser } from "@/lib/authz";
import { db } from "@/lib/db";
import { DeleteLocationButton, LocationDialog } from "./location-controls";

export const metadata = { title: "Locations" };

export default async function LocationsPage() {
  const user = await requireUser();
  if (user.role !== "ADMIN") redirect("/");
  const locations = await db.location.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { items: true, assignments: true, events: true } } },
  });

  return (
    <div className="mx-auto grid max-w-2xl gap-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Locations</h1>
          <p className="text-sm text-muted-foreground">Offices, floors and storerooms where items can be.</p>
        </div>
        <LocationDialog />
      </div>
      <div className="rounded-xl border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead className="text-right">Items here</TableHead>
              <TableHead className="w-0" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {locations.length === 0 && (
              <TableRow>
                <TableCell colSpan={3} className="h-24 text-center text-muted-foreground">
                  No locations yet.
                </TableCell>
              </TableRow>
            )}
            {locations.map((l) => {
              const used = l._count.items + l._count.assignments + l._count.events > 0;
              return (
                <TableRow key={l.id}>
                  <TableCell className="font-medium">{l.name}</TableCell>
                  <TableCell className="text-right tabular-nums">{l._count.items}</TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <LocationDialog location={{ id: l.id, name: l.name }} />
                      <DeleteLocationButton location={{ id: l.id, name: l.name }} disabled={used} />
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
