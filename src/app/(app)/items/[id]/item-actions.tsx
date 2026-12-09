"use client";

import * as React from "react";
import Link from "next/link";
import type { ItemStatus } from "@prisma/client";
import {
  ArrowRightLeftIcon,
  MapPinIcon,
  PencilIcon,
  StickyNoteIcon,
  Trash2Icon,
  UndoIcon,
  UserCheckIcon,
  WrenchIcon,
} from "lucide-react";
import { ActionDialog } from "@/components/action-dialog";
import { ConfirmAction } from "@/components/confirm-button";
import { Field } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toDateInput } from "@/lib/format";
import { ITEM_STATUSES, STATUS_LABEL } from "@/lib/labels";
import {
  addNoteAction,
  assignItemAction,
  changeStatusAction,
  deleteItemAction,
  moveItemAction,
  recordRepairAction,
  unassignItemAction,
} from "../actions";

type PersonOption = { id: string; name: string; jobTitle: string; locationId: string };
type LocationOption = { id: string; name: string };
type ItemSummary = {
  id: string;
  assetTag: string;
  status: ItemStatus;
  assigneeName: string | null;
  locationId: string | null;
  /** Only items without history beyond their purchase can be deleted. */
  deletable: boolean;
};

// Radix Select can't hold an empty value; this stands for "no location / keep current".
const NONE = "__none";

function LocationSelect({
  locations,
  value,
  defaultValue,
  onValueChange,
  error,
  label = "Location",
  hint,
  noneLabel = "No location",
}: {
  locations: LocationOption[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (v: string) => void;
  error?: string[];
  label?: string;
  hint?: string;
  noneLabel?: string;
}) {
  const [inner, setInner] = React.useState(defaultValue || NONE);
  const current = value !== undefined ? value || NONE : inner;
  return (
    <Field label={label} htmlFor="locationId" error={error} hint={hint}>
      <input type="hidden" name="locationId" value={current === NONE ? "" : current} />
      <Select
        value={current}
        onValueChange={(v) => {
          setInner(v);
          onValueChange?.(v === NONE ? "" : v);
        }}
      >
        <SelectTrigger id="locationId" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>{noneLabel}</SelectItem>
          {locations.map((l) => (
            <SelectItem key={l.id} value={l.id}>
              {l.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

const today = () => toDateInput(new Date());

function DateField({ error }: { error?: string[] }) {
  return (
    <Field label="Date *" htmlFor="occurredAt" error={error} hint="When it actually happened">
      <Input id="occurredAt" name="occurredAt" type="date" defaultValue={today()} required />
    </Field>
  );
}

function NotesField({ label = "Notes", error, required = false, placeholder }: { label?: string; error?: string[]; required?: boolean; placeholder?: string }) {
  return (
    <Field label={label} htmlFor="notes" error={error}>
      <Textarea id="notes" name="notes" rows={3} required={required} placeholder={placeholder} />
    </Field>
  );
}

function AssignFields({
  people,
  locations,
  error,
}: {
  people: PersonOption[];
  locations: LocationOption[];
  error: Record<string, string[] | undefined>;
}) {
  const [jobTitle, setJobTitle] = React.useState("");
  const [locationId, setLocationId] = React.useState("");

  return (
    <>
      <Field label="Person *" htmlFor="personId" error={error.personId}>
        <Select
          name="personId"
          onValueChange={(id) => {
            const p = people.find((x) => x.id === id);
            setJobTitle(p?.jobTitle ?? "");
            setLocationId(p?.locationId ?? "");
          }}
        >
          <SelectTrigger id="personId" className="w-full">
            <SelectValue placeholder={people.length ? "Choose a person" : "No active people — add one first"} />
          </SelectTrigger>
          <SelectContent>
            {people.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Job title" htmlFor="jobTitle" error={error.jobTitle} hint="Also updates the person's title">
          <Input id="jobTitle" name="jobTitle" value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} placeholder="Designer" />
        </Field>
        <LocationSelect locations={locations} value={locationId} onValueChange={setLocationId} error={error.locationId} />
      </div>
      <DateField error={error.occurredAt} />
      <NotesField error={error.notes} />
    </>
  );
}

export function ItemActions({
  item,
  people,
  locations,
}: {
  item: ItemSummary;
  people: PersonOption[];
  locations: LocationOption[];
}) {
  const assigned = !!item.assigneeName;
  const retired = item.status === "RETIRED";
  const statusOptions = ITEM_STATUSES.filter((s) => s !== item.status && (s !== "IN_USE" || assigned));

  return (
    <div className="flex flex-wrap gap-2">
      {!retired && (
        <ActionDialog
          title={assigned ? "Reassign item" : "Assign item"}
          description={
            assigned
              ? `Currently held by ${item.assigneeName}. Pick the same person to record a new job title or location.`
              : "Hand this item over to someone."
          }
          trigger={
            <Button>
              <UserCheckIcon /> {assigned ? "Reassign" : "Assign"}
            </Button>
          }
          action={assignItemAction.bind(null, item.id)}
          submitLabel="Assign"
        >
          {(s) => <AssignFields people={people} locations={locations} error={s.fieldErrors ?? {}} />}
        </ActionDialog>
      )}

      {assigned && (
        <ActionDialog
          title="Return item"
          description={`Take ${item.assetTag} back from ${item.assigneeName}.`}
          trigger={
            <Button variant="outline">
              <UndoIcon /> Return
            </Button>
          }
          action={unassignItemAction.bind(null, item.id)}
          submitLabel="Return item"
        >
          {(s) => (
            <>
              <Field label="Move to *" htmlFor="toStatus" error={s.fieldErrors?.toStatus}>
                <Select name="toStatus" defaultValue="IN_STORAGE">
                  <SelectTrigger id="toStatus" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(["IN_STORAGE", "IN_REPAIR", "RETIRED"] as const).map((st) => (
                      <SelectItem key={st} value={st}>
                        {STATUS_LABEL[st]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <LocationSelect
                locations={locations}
                label="Goes to"
                noneLabel="Keep current location"
                hint="e.g. the storeroom it's returned to"
                error={s.fieldErrors?.locationId}
              />
              <DateField error={s.fieldErrors?.occurredAt} />
              <NotesField error={s.fieldErrors?.notes} placeholder="Reason, condition on return…" />
            </>
          )}
        </ActionDialog>
      )}

      {!retired && (
        <ActionDialog
          title="Record repair"
          description={item.status === "IN_REPAIR" ? "The item will go back into use (or storage if unassigned)." : undefined}
          trigger={
            <Button variant="outline">
              <WrenchIcon /> Repair
            </Button>
          }
          action={recordRepairAction.bind(null, item.id)}
          submitLabel="Record repair"
        >
          {(s) => (
            <>
              <DateField error={s.fieldErrors?.occurredAt} />
              <NotesField label="What was repaired *" required error={s.fieldErrors?.notes} placeholder="Replaced screen at vendor" />
              <Field label="Cost" htmlFor="cost" error={s.fieldErrors?.cost} hint="Leave empty if free or under warranty">
                <Input id="cost" name="cost" inputMode="decimal" placeholder="149.00" />
              </Field>
              <Field label="New condition" htmlFor="condition" error={s.fieldErrors?.condition} hint="Leave empty to keep the current condition notes">
                <Input id="condition" name="condition" placeholder="Good, 8/10" />
              </Field>
            </>
          )}
        </ActionDialog>
      )}

      {!assigned && (
        <ActionDialog
          title="Move item"
          description="Record that this item moved to another location."
          trigger={
            <Button variant="outline">
              <MapPinIcon /> Move
            </Button>
          }
          action={moveItemAction.bind(null, item.id)}
          submitLabel="Move item"
        >
          {(s) => (
            <>
              <Field label="To *" htmlFor="locationId" error={s.fieldErrors?.locationId}>
                <Select name="locationId">
                  <SelectTrigger id="locationId" className="w-full">
                    <SelectValue placeholder={locations.length ? "Choose a location" : "No locations — add one in Settings"} />
                  </SelectTrigger>
                  <SelectContent>
                    {locations
                      .filter((l) => l.id !== item.locationId)
                      .map((l) => (
                        <SelectItem key={l.id} value={l.id}>
                          {l.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </Field>
              <DateField error={s.fieldErrors?.occurredAt} />
              <NotesField error={s.fieldErrors?.notes} />
            </>
          )}
        </ActionDialog>
      )}

      <ActionDialog
        title="Add note"
        trigger={
          <Button variant="outline">
            <StickyNoteIcon /> Note
          </Button>
        }
        action={addNoteAction.bind(null, item.id)}
        submitLabel="Add note"
      >
        {(s) => (
          <>
            <DateField error={s.fieldErrors?.occurredAt} />
            <NotesField label="Note *" required error={s.fieldErrors?.notes} placeholder='e.g. "screen not working", "good 7/10"' />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="setCondition" defaultChecked className="size-4 accent-primary" />
              Also set as the item&apos;s current condition
            </label>
          </>
        )}
      </ActionDialog>

      <ActionDialog
        title="Change status"
        description={
          item.assigneeName
            ? `Moving to storage or retired also returns it from ${item.assigneeName}. "In repair" keeps the assignee.`
            : '"In use" requires assigning the item to someone.'
        }
        trigger={
          <Button variant="outline">
            <ArrowRightLeftIcon /> Status
          </Button>
        }
        action={changeStatusAction.bind(null, item.id)}
        submitLabel="Update status"
      >
        {(s) => (
          <>
            <Field label="New status *" htmlFor="toStatus" error={s.fieldErrors?.toStatus}>
              <Select name="toStatus" defaultValue={statusOptions[0]}>
                <SelectTrigger id="toStatus" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {statusOptions.map((st) => (
                    <SelectItem key={st} value={st}>
                      {STATUS_LABEL[st]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <DateField error={s.fieldErrors?.occurredAt} />
            <NotesField error={s.fieldErrors?.notes} placeholder="Reason" />
          </>
        )}
      </ActionDialog>

      <Button variant="outline" asChild>
        <Link href={`/items/${item.id}/edit`}>
          <PencilIcon /> Edit
        </Link>
      </Button>

      {item.deletable && (
        <ConfirmAction
          title={`Delete ${item.assetTag}?`}
          description="Use this only for an item entered by mistake. Once an item has history it can't be deleted; retire it instead."
          confirmLabel="Delete"
          action={() => deleteItemAction(item.id)}
          trigger={
            <Button variant="destructive" size="icon" aria-label="Delete item" title="Delete item">
              <Trash2Icon />
            </Button>
          }
        />
      )}
    </div>
  );
}
