"use client";

import * as React from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// Radix Select can't hold an empty value; this sentinel stands for "none" and is submitted as "".
const NONE = "__none";

/** A select that may be left empty. Submits `name` as "" when nothing is chosen. */
export function OptionalSelect({
  id,
  name,
  options,
  defaultValue,
  noneLabel = "Ninguno",
}: {
  id: string;
  name: string;
  options: { id: string; name: string }[];
  defaultValue?: string | null;
  noneLabel?: string;
}) {
  const [value, setValue] = React.useState(defaultValue || NONE);
  return (
    <>
      <input type="hidden" name={name} value={value === NONE ? "" : value} />
      <Select value={value} onValueChange={setValue}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>{noneLabel}</SelectItem>
          {options.map((o) => (
            <SelectItem key={o.id} value={o.id}>
              {o.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
}
