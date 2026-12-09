"use client";

import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { ActionDialog } from "@/components/action-dialog";
import { ConfirmAction } from "@/components/confirm-button";
import { Field } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { deleteLocationAction, saveLocationAction } from "../actions";

type LocationRef = { id: string; name: string; branchId: string };

export function LocationDialog({ location, branches }: { location?: LocationRef; branches: { id: string; name: string }[] }) {
  return (
    <ActionDialog
      title={location ? "Edit location" : "Add location"}
      trigger={
        location ? (
          <Button variant="ghost" size="icon-sm" aria-label={`Edit ${location.name}`}>
            <PencilIcon />
          </Button>
        ) : (
          <Button>
            <PlusIcon /> Add location
          </Button>
        )
      }
      action={saveLocationAction.bind(null, location?.id ?? null)}
    >
      {(s) => (
        <>
          <Field label="Branch *" htmlFor="branchId" error={s.fieldErrors?.branchId}>
            <Select name="branchId" defaultValue={location?.branchId}>
              <SelectTrigger id="branchId" className="w-full">
                <SelectValue placeholder={branches.length ? "Choose a branch" : "Add a branch first"} />
              </SelectTrigger>
              <SelectContent>
                {branches.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Name *" htmlFor="name" error={s.fieldErrors?.name}>
            <Input id="name" name="name" defaultValue={location?.name} required autoFocus />
          </Field>
        </>
      )}
    </ActionDialog>
  );
}

export function DeleteLocationButton({ location, disabled }: { location: LocationRef; disabled: boolean }) {
  if (disabled) {
    return (
      <Button variant="ghost" size="icon-sm" disabled title="In use by items or their history">
        <Trash2Icon />
      </Button>
    );
  }
  return (
    <ConfirmAction
      title={`Delete "${location.name}"?`}
      description="No items or history use this location; it will be removed."
      confirmLabel="Delete"
      action={() => deleteLocationAction(location.id)}
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label={`Delete ${location.name}`}>
          <Trash2Icon />
        </Button>
      }
    />
  );
}
