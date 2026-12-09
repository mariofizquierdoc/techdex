"use client";

import { PencilIcon, PlusIcon } from "lucide-react";
import { ActionDialog } from "@/components/action-dialog";
import { ConfirmAction } from "@/components/confirm-button";
import { Field } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { OptionalSelect } from "@/components/optional-select";
import { savePersonAction, setPersonActiveAction } from "./actions";

type Option = { id: string; name: string };
type PersonRef = {
  id: string;
  name: string;
  email: string;
  jobTitle: string | null;
  departmentId: string | null;
  branchId: string | null;
};

export function PersonDialog({ person, departments, branches }: { person?: PersonRef; departments: Option[]; branches: Option[] }) {
  return (
    <ActionDialog
      title={person ? "Edit person" : "Add person"}
      trigger={
        person ? (
          <Button variant="ghost" size="icon-sm" aria-label={`Edit ${person.name}`}>
            <PencilIcon />
          </Button>
        ) : (
          <Button>
            <PlusIcon /> Add person
          </Button>
        )
      }
      action={savePersonAction.bind(null, person?.id ?? null)}
      submitLabel={person ? "Save" : "Add person"}
    >
      {(s) => (
        <>
          <Field label="Name *" htmlFor="name" error={s.fieldErrors?.name}>
            <Input id="name" name="name" defaultValue={person?.name} required autoFocus />
          </Field>
          <Field label="Email *" htmlFor="email" error={s.fieldErrors?.email}>
            <Input id="email" name="email" type="email" defaultValue={person?.email} required />
          </Field>
          <Field label="Job title" htmlFor="jobTitle" error={s.fieldErrors?.jobTitle} hint="Copied onto each new assignment">
            <Input id="jobTitle" name="jobTitle" defaultValue={person?.jobTitle ?? ""} placeholder="Designer" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Department" htmlFor="departmentId" error={s.fieldErrors?.departmentId}>
              <OptionalSelect id="departmentId" name="departmentId" options={departments} defaultValue={person?.departmentId} />
            </Field>
            <Field label="Branch" htmlFor="branchId" error={s.fieldErrors?.branchId}>
              <OptionalSelect id="branchId" name="branchId" options={branches} defaultValue={person?.branchId} />
            </Field>
          </div>
        </>
      )}
    </ActionDialog>
  );
}

export function ToggleActiveButton({ person }: { person: { id: string; name: string; active: boolean } }) {
  return (
    <ConfirmAction
      title={person.active ? `Deactivate ${person.name}?` : `Reactivate ${person.name}?`}
      description={
        person.active
          ? "Inactive people keep their history but can't receive items. Use this when someone leaves."
          : "They will be able to receive items again."
      }
      confirmLabel={person.active ? "Deactivate" : "Reactivate"}
      action={() => setPersonActiveAction(person.id, !person.active)}
      trigger={
        <Button variant="ghost" size="sm">
          {person.active ? "Deactivate" : "Reactivate"}
        </Button>
      }
    />
  );
}
