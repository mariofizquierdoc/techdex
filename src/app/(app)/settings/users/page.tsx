import { redirect } from "next/navigation";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireUser } from "@/lib/authz";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { CreateUserDialog, DeleteUserButton, JobTitleDialog, ResetPasswordDialog, RoleSelect } from "./user-controls";

export const metadata = { title: "Usuarios" };

export default async function UsersPage() {
  const me = await requireUser();
  if (me.role !== "ADMIN") redirect("/");
  const users = await db.user.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true, email: true, jobTitle: true, role: true, createdAt: true },
  });

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Usuarios</h1>
          <p className="text-sm text-muted-foreground">
            Quién puede iniciar sesión. Los administradores pueden editar; los lectores solo pueden ver. El cargo se
            imprime en las actas que firma el usuario.
          </p>
        </div>
        <CreateUserDialog />
      </div>
      <div className="rounded-xl border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nombre</TableHead>
              <TableHead>Correo</TableHead>
              <TableHead>Cargo</TableHead>
              <TableHead>Rol</TableHead>
              <TableHead>Creado</TableHead>
              <TableHead className="w-0" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.map((u) => (
              <TableRow key={u.id}>
                <TableCell className="font-medium">
                  {u.name}
                  {u.id === me.id && <span className="ml-1.5 text-xs text-muted-foreground">(usted)</span>}
                </TableCell>
                <TableCell>{u.email}</TableCell>
                <TableCell>
                  <div className="flex items-center gap-1">
                    <span className={u.jobTitle ? undefined : "text-muted-foreground"}>{u.jobTitle ?? "—"}</span>
                    <JobTitleDialog user={{ id: u.id, name: u.name, jobTitle: u.jobTitle }} />
                  </div>
                </TableCell>
                <TableCell>
                  <RoleSelect userId={u.id} role={u.role} disabled={u.id === me.id} />
                </TableCell>
                <TableCell>{formatDate(u.createdAt)}</TableCell>
                <TableCell>
                  <div className="flex justify-end gap-1">
                    <ResetPasswordDialog user={{ id: u.id, name: u.name }} />
                    {u.id !== me.id && <DeleteUserButton user={{ id: u.id, name: u.name }} />}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
