import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireUser } from "@/lib/authz";
import { db } from "@/lib/db";
import { UrlFilter } from "@/components/url-filter";
import { PersonDialog, ToggleActiveButton } from "./person-dialog";

export const metadata = { title: "Personas" };

export default async function PeoplePage({ searchParams }: { searchParams: Promise<{ department?: string; branch?: string }> }) {
  const { department, branch } = await searchParams;
  const user = await requireUser();
  const isAdmin = user.role === "ADMIN";
  const [people, departments, branches] = await Promise.all([
    db.person.findMany({
      where: { departmentId: department || undefined, branchId: branch || undefined },
      orderBy: [{ active: "desc" }, { name: "asc" }],
      include: {
        department: true,
        branch: true,
        _count: { select: { assignments: { where: { endedAt: null } } } },
        assignments: { orderBy: { startedAt: "desc" }, take: 1, select: { location: { select: { name: true } } } },
      },
    }),
    db.department.findMany({ orderBy: { name: "asc" } }),
    db.branch.findMany({ orderBy: { name: "asc" } }),
  ]);
  const options = { departments: departments.map(({ id, name }) => ({ id, name })), branches: branches.map(({ id, name }) => ({ id, name })) };

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Personas</h1>
          <p className="text-sm text-muted-foreground">Todas las personas a quienes se puede asignar equipos.</p>
        </div>
        {isAdmin && <PersonDialog {...options} />}
      </div>

      <div className="flex flex-wrap gap-2">
        <UrlFilter param="department" placeholder="Todos los departamentos" options={options.departments} />
        <UrlFilter param="branch" placeholder="Todas las sucursales" options={options.branches} />
      </div>

      <div className="rounded-xl border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nombre</TableHead>
              <TableHead>Correo</TableHead>
              <TableHead>Departamento</TableHead>
              <TableHead>Sucursal</TableHead>
              <TableHead>Último cargo conocido</TableHead>
              <TableHead className="text-right">Equipos a cargo</TableHead>
              <TableHead>Estado</TableHead>
              {isAdmin && <TableHead className="w-0" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {people.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="h-24 text-center text-muted-foreground">
                  Aún no hay personas.
                </TableCell>
              </TableRow>
            )}
            {people.map((p) => (
              <TableRow key={p.id} className={p.active ? "" : "text-muted-foreground"}>
                <TableCell>
                  <Link href={`/people/${p.id}`} className="font-medium hover:underline">
                    {p.name}
                  </Link>
                </TableCell>
                <TableCell>{p.email}</TableCell>
                <TableCell>{p.department?.name ?? "—"}</TableCell>
                <TableCell>{p.branch?.name ?? "—"}</TableCell>
                <TableCell>
                  {[p.jobTitle, p.assignments[0]?.location?.name].filter(Boolean).join(" · ") || "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">{p._count.assignments}</TableCell>
                <TableCell>
                  {p.active ? <Badge variant="secondary">Activa</Badge> : <Badge variant="outline">Inactiva</Badge>}
                </TableCell>
                {isAdmin && (
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <PersonDialog
                        person={{ id: p.id, name: p.name, email: p.email, jobTitle: p.jobTitle, nationalId: p.nationalId, departmentId: p.departmentId, branchId: p.branchId }}
                        {...options}
                      />
                      <ToggleActiveButton person={p} />
                    </div>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
