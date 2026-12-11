"use client";

import * as React from "react";
import type { Role } from "@prisma/client";
import { KeyRoundIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { ActionDialog } from "@/components/action-dialog";
import { ConfirmAction } from "@/components/confirm-button";
import { Field } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ROLE_LABEL } from "@/lib/labels";
import { createUserAction, deleteUserAction, resetPasswordAction, setUserJobTitleAction, setUserRoleAction } from "../actions";


export function CreateUserDialog() {
  return (
    <ActionDialog
      title="Agregar usuario"
      description="Comparta la contraseña de forma segura; por ahora no pueden cambiarla por su cuenta."
      trigger={
        <Button>
          <PlusIcon /> Agregar usuario
        </Button>
      }
      action={createUserAction}
      submitLabel="Crear usuario"
    >
      {(s) => (
        <>
          <Field label="Nombre *" htmlFor="name" error={s.fieldErrors?.name}>
            <Input id="name" name="name" required autoFocus />
          </Field>
          <Field label="Correo *" htmlFor="email" error={s.fieldErrors?.email}>
            <Input id="email" name="email" type="email" required />
          </Field>
          <Field label="Cargo" htmlFor="jobTitle" error={s.fieldErrors?.jobTitle} hint="Se imprime en las actas que firma">
            <Input id="jobTitle" name="jobTitle" maxLength={100} placeholder="Soporte Técnico" />
          </Field>
          <Field label="Rol *" htmlFor="role" error={s.fieldErrors?.role}>
            <Select name="role" defaultValue="VIEWER">
              <SelectTrigger id="role" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="VIEWER">Lector (solo lectura)</SelectItem>
                <SelectItem value="ADMIN">Administrador (puede editar)</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="Contraseña *" htmlFor="password" error={s.fieldErrors?.password} hint="Al menos 8 caracteres">
            <Input id="password" name="password" type="password" autoComplete="new-password" required minLength={8} />
          </Field>
        </>
      )}
    </ActionDialog>
  );
}

export function RoleSelect({ userId, role, disabled }: { userId: string; role: Role; disabled: boolean }) {
  const [pending, startTransition] = React.useTransition();
  return (
    <Select
      value={role}
      disabled={disabled || pending}
      onValueChange={(value) =>
        startTransition(async () => {
          const res = await setUserRoleAction(userId, value);
          if (res.error) toast.error(res.error);
          else toast.success(res.message ?? "Rol actualizado");
        })
      }
    >
      <SelectTrigger size="sm" className="w-28" aria-label="Rol">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
          <SelectItem key={r} value={r}>
            {ROLE_LABEL[r]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function JobTitleDialog({ user }: { user: { id: string; name: string; jobTitle: string | null } }) {
  return (
    <ActionDialog
      title={`Cargo de ${user.name}`}
      description="Se imprime como cargo de quien entrega o recibe en las actas."
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label={`Editar cargo de ${user.name}`} title="Editar cargo">
          <PencilIcon />
        </Button>
      }
      action={setUserJobTitleAction.bind(null, user.id)}
      submitLabel="Guardar"
    >
      {(s) => (
        <Field label="Cargo" htmlFor="jobTitle" error={s.fieldErrors?.jobTitle}>
          <Input id="jobTitle" name="jobTitle" defaultValue={user.jobTitle ?? ""} maxLength={100} autoFocus />
        </Field>
      )}
    </ActionDialog>
  );
}

export function ResetPasswordDialog({ user }: { user: { id: string; name: string } }) {
  return (
    <ActionDialog
      title={`Restablecer contraseña de ${user.name}`}
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label={`Restablecer contraseña de ${user.name}`} title="Restablecer contraseña">
          <KeyRoundIcon />
        </Button>
      }
      action={resetPasswordAction.bind(null, user.id)}
      submitLabel="Restablecer contraseña"
    >
      {(s) => (
        <Field label="Nueva contraseña *" htmlFor="password" error={s.fieldErrors?.password} hint="Al menos 8 caracteres">
          <Input id="password" name="password" type="password" autoComplete="new-password" required minLength={8} autoFocus />
        </Field>
      )}
    </ActionDialog>
  );
}

export function DeleteUserButton({ user }: { user: { id: string; name: string } }) {
  return (
    <ConfirmAction
      title={`¿Eliminar a ${user.name}?`}
      description="Ya no podrá iniciar sesión."
      confirmLabel="Eliminar"
      action={() => deleteUserAction(user.id)}
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label={`Eliminar a ${user.name}`} title="Eliminar usuario">
          <Trash2Icon />
        </Button>
      }
    />
  );
}
