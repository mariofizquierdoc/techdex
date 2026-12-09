"use client";

import * as React from "react";
import Link from "next/link";
import type { ServiceStatus, ServiceType } from "@prisma/client";
import { DownloadIcon, SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RenewalBadge, ServiceStatusBadge } from "@/components/service-status-badge";
import { formatCents, formatDate } from "@/lib/format";
import { SERVICE_STATUSES, SERVICE_STATUS_LABEL, SERVICE_TYPES, SERVICE_TYPE_LABEL } from "@/lib/labels";

export type ServiceRow = {
  id: string;
  type: ServiceType;
  name: string;
  identifier: string | null;
  contract: string | null;
  vendor: string | null;
  holder: string | null;
  branch: string | null;
  monthlyCents: number | null;
  renewsAt: string | null;
  renewal: "expired" | "soon" | "ok" | null;
  status: ServiceStatus;
};

const ALL = "__all";

function FilterSelect({ value, onChange, placeholder, options }: { value: string; onChange: (v: string) => void; placeholder: string; options: [string, string][] }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-40">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{placeholder}</SelectItem>
        {options.map(([v, label]) => (
          <SelectItem key={v} value={v}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function toCsv(rows: ServiceRow[]): string {
  const header = ["Tipo", "Nombre", "Número/identificador", "Contrato", "Proveedor", "Responsable", "Sucursal", "Mensual", "Renueva", "Estado"];
  const esc = (v: string | null) => `"${(v ?? "").replaceAll('"', '""')}"`;
  const lines = rows.map((r) =>
    [
      SERVICE_TYPE_LABEL[r.type],
      r.name,
      r.identifier,
      r.contract,
      r.vendor,
      r.holder,
      r.branch,
      r.monthlyCents != null ? (r.monthlyCents / 100).toFixed(2) : null,
      r.renewsAt?.slice(0, 10) ?? null,
      SERVICE_STATUS_LABEL[r.status],
    ]
      .map(esc)
      .join(","),
  );
  return [header.map(esc).join(","), ...lines].join("\r\n");
}

export function ServicesTable({ rows, branches, vendors }: { rows: ServiceRow[]; branches: string[]; vendors: string[] }) {
  const [query, setQuery] = React.useState("");
  const [type, setType] = React.useState(ALL);
  const [status, setStatus] = React.useState(ALL);
  const [branch, setBranch] = React.useState(ALL);
  const [vendor, setVendor] = React.useState(ALL);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (type !== ALL && r.type !== type) return false;
      if (status !== ALL && r.status !== status) return false;
      if (branch !== ALL && r.branch !== branch) return false;
      if (vendor !== ALL && r.vendor !== vendor) return false;
      if (!q) return true;
      return [r.name, r.identifier, r.contract, r.vendor, r.holder, r.branch].some((v) => v?.toLowerCase().includes(q));
    });
  }, [rows, query, type, status, branch, vendor]);

  const monthlyTotal = filtered.reduce((sum, r) => sum + (r.status !== "CANCELLED" ? (r.monthlyCents ?? 0) : 0), 0);

  function exportCsv() {
    const blob = new Blob([toCsv(filtered)], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `techdex-services-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Buscar nombre, número, responsable…" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-8" />
        </div>
        <FilterSelect value={type} onChange={setType} placeholder="Todos los tipos" options={SERVICE_TYPES.map((t) => [t, SERVICE_TYPE_LABEL[t]])} />
        <FilterSelect value={status} onChange={setStatus} placeholder="Todos los estados" options={SERVICE_STATUSES.map((s) => [s, SERVICE_STATUS_LABEL[s]])} />
        <FilterSelect value={branch} onChange={setBranch} placeholder="Todas las sucursales" options={branches.map((b) => [b, b])} />
        <FilterSelect value={vendor} onChange={setVendor} placeholder="Todos los proveedores" options={vendors.map((v) => [v, v])} />
        <Button variant="outline" className="ml-auto" onClick={exportCsv} disabled={filtered.length === 0}>
          <DownloadIcon /> Exportar CSV
        </Button>
      </div>

      <div className="rounded-xl border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Servicio</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead>Proveedor</TableHead>
              <TableHead>Responsable</TableHead>
              <TableHead>Sucursal</TableHead>
              <TableHead className="text-right">Al mes</TableHead>
              <TableHead>Renueva</TableHead>
              <TableHead>Estado</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="h-24 text-center text-muted-foreground">
                  Ningún servicio coincide.
                </TableCell>
              </TableRow>
            )}
            {filtered.map((r) => (
              <TableRow key={r.id}>
                <TableCell>
                  <Link href={`/services/${r.id}`} className="font-medium hover:underline">
                    {r.name}
                  </Link>
                  <div className="text-xs text-muted-foreground">{[r.identifier, r.contract && `in ${r.contract}`].filter(Boolean).join(" · ")}</div>
                </TableCell>
                <TableCell className="whitespace-nowrap">{SERVICE_TYPE_LABEL[r.type]}</TableCell>
                <TableCell>{r.vendor ?? "—"}</TableCell>
                <TableCell>{r.holder ?? "—"}</TableCell>
                <TableCell>{r.branch ?? "—"}</TableCell>
                <TableCell className="text-right tabular-nums">{r.monthlyCents != null ? formatCents(r.monthlyCents) : "—"}</TableCell>
                <TableCell className="whitespace-nowrap">
                  <span className="inline-flex items-center gap-1.5">
                    {formatDate(r.renewsAt)}
                    {r.status !== "CANCELLED" && <RenewalBadge state={r.renewal} />}
                  </span>
                </TableCell>
                <TableCell>
                  <ServiceStatusBadge status={r.status} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell colSpan={5} className="text-muted-foreground">
                {filtered.length} servicio{filtered.length === 1 ? "" : "s"} · el total mensual excluye los cancelados
              </TableCell>
              <TableCell className="text-right font-semibold tabular-nums">{formatCents(monthlyTotal)}</TableCell>
              <TableCell colSpan={2} />
            </TableRow>
          </TableFooter>
        </Table>
      </div>
    </div>
  );
}
