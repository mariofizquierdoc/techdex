"use client";

import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { ActionDialog } from "@/components/action-dialog";
import { ConfirmAction } from "@/components/confirm-button";
import { Field } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { deleteLocationAction, saveLocationAction } from "../actions";

type LocationRef = { id: string; name: string };

export function LocationDialog({ location }: { location?: LocationRef }) {
  return (
    <ActionDialog
      title={location ? "Rename location" : "Add location"}
      trigger={
        location ? (
          <Button variant="ghost" size="icon-sm" aria-label={`Rename ${location.name}`}>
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
        <Field label="Name *" htmlFor="name" error={s.fieldErrors?.name}>
          <Input id="name" name="name" defaultValue={location?.name} required autoFocus />
        </Field>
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
