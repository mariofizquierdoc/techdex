import { redirect } from "next/navigation";
import { NamedList } from "@/components/named-list";
import { requireUser } from "@/lib/authz";
import { db } from "@/lib/db";
import { deleteDepartmentAction, saveDepartmentAction } from "../actions";

export const metadata = { title: "Departamentos" };

export default async function DepartmentsPage() {
  const user = await requireUser();
  if (user.role !== "ADMIN") redirect("/");
  const departments = await db.department.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { people: true, assignments: true } } },
  });

  return (
    <div className="mx-auto grid max-w-2xl gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Departamentos</h1>
        <p className="text-sm text-muted-foreground">Las personas pertenecen a un departamento, y los equipos compartidos se pueden asignar a uno.</p>
      </div>
      <NamedList
        noun="departamento"
        gender="m"
        countLabel="Personas"
        rows={departments.map((d) => ({
          id: d.id,
          name: d.name,
          count: d._count.people,
          inUse: d._count.people + d._count.assignments > 0,
        }))}
        saveAction={saveDepartmentAction}
        deleteAction={deleteDepartmentAction}
      />
    </div>
  );
}
