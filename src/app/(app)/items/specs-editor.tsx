"use client";

import * as React from "react";
import { PlusIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MAX_SPECS } from "@/lib/validation";

type Row = { key: number; name: string; value: string };

/**
 * Key/value editor for Item.specs. Rows are serialised into one hidden `specs` input as a JSON
 * object, because formToObject keeps a single value per field name.
 */
export function SpecsEditor({
  defaultValue,
  name = "specs",
  namePlaceholder = "RAM",
  valuePlaceholder = "16 GB",
}: {
  defaultValue?: [string, string][];
  /** Form field name for the hidden JSON input; the first row's input gets this as its id. */
  name?: string;
  namePlaceholder?: string;
  valuePlaceholder?: string;
}) {
  const nextKey = React.useRef(0);
  const row = (name = "", value = ""): Row => ({ key: nextKey.current++, name, value });
  const [rows, setRows] = React.useState<Row[]>(() =>
    defaultValue?.length ? defaultValue.map(([n, v]) => row(n, v)) : [row()],
  );

  const json = JSON.stringify(
    Object.fromEntries(rows.filter((r) => r.name.trim() && r.value.trim()).map((r) => [r.name.trim(), r.value.trim()])),
  );
  const update = (key: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  return (
    <div className="grid gap-2">
      <input type="hidden" name={name} value={json} />
      {rows.map((r, i) => (
        <div key={r.key} className="flex gap-2">
          <Input id={i === 0 ? name : undefined} aria-label="Nombre" placeholder={namePlaceholder} value={r.name} onChange={(e) => update(r.key, { name: e.target.value })} className="w-40" />
          <Input aria-label="Valor" placeholder={valuePlaceholder} value={r.value} onChange={(e) => update(r.key, { value: e.target.value })} />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Quitar fila"
            onClick={() => setRows((rs) => (rs.length > 1 ? rs.filter((x) => x.key !== r.key) : [row()]))}
          >
            <XIcon />
          </Button>
        </div>
      ))}
      <div>
        <Button type="button" variant="outline" size="sm" disabled={rows.length >= MAX_SPECS} onClick={() => setRows((rs) => [...rs, row()])}>
          <PlusIcon /> Agregar fila
        </Button>
      </div>
    </div>
  );
}
