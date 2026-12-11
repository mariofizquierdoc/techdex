import Link from "next/link";
import type { ActaType, Prisma } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { actaRefInclude, toActaRef } from "@/lib/acta-refs";
import { requireUser } from "@/lib/authz";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { ACTA_TYPE_LABEL } from "@/lib/labels";
import { ActaLinks, ActaStatusBadge } from "./acta-controls";

export const metadata = { title: "Actas" };

const STATES = { todas: "Todas", pendientes: "Pendientes de firma", firmadas: "Firmadas" } as const;
type State = keyof typeof STATES;

const selectClass =
  "h-8 rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export default async function ActasPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  const isAdmin = user.role === "ADMIN";
  const sp = await searchParams;
  const state: State = sp.estado && sp.estado in STATES ? (sp.estado as State) : "todas";
  const type = sp.tipo === "DELIVERY" || sp.tipo === "RETURN" ? (sp.tipo as ActaType) : undefined;
  const q = sp.q?.trim() ?? "";

  const where: Prisma.ActaWhereInput = {
    ...(type ? { type } : {}),
    ...(state === "pendientes" ? { signedAt: null } : state === "firmadas" ? { signedAt: { not: null } } : {}),
    ...(q
      ? {
          OR: [
            { number: { contains: q } },
            { person: { name: { contains: q } } },
            { items: { some: { item: { assetTag: { contains: q } } } } },
          ],
        }
      : {}),
  };
  const [actas, pending] = await Promise.all([
    db.acta.findMany({
      where,
      // Pending first (null signedAt sorts first in SQLite ascending), then newest.
      orderBy: [{ signedAt: { sort: "asc", nulls: "first" } }, { issuedAt: "desc" }, { number: "desc" }],
      take: 500,
      include: {
        ...actaRefInclude,
        person: { select: { id: true, name: true } },
        items: { orderBy: { position: "asc" }, include: { item: { select: { id: true, assetTag: true } } } },
      },
    }),
    db.acta.count({ where: { signedAt: null } }),
  ]);

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Actas</h1>
        <p className="text-sm text-muted-foreground">
          Actas de entrega y devolución de equipos. {pending > 0 ? `${pending} pendiente${pending === 1 ? "" : "s"} de firma.` : "Todas están firmadas."}
          {isAdmin && " Se generan desde la ficha del equipo o de la persona."}
        </p>
      </div>

      <form className="flex flex-wrap items-center gap-2" action="/actas">
        <Input name="q" defaultValue={q} placeholder="Buscar por número, persona o código" className="w-72" aria-label="Buscar" />
        <select name="tipo" defaultValue={type ?? ""} className={selectClass} aria-label="Tipo">
          <option value="">Entrega y devolución</option>
          <option value="DELIVERY">Entrega</option>
          <option value="RETURN">Devolución</option>
        </select>
        <select name="estado" defaultValue={state} className={selectClass} aria-label="Estado">
          {(Object.keys(STATES) as State[]).map((s) => (
            <option key={s} value={s}>
              {STATES[s]}
            </option>
          ))}
        </select>
        <Button type="submit" variant="outline">
          Filtrar
        </Button>
        {(q || type || state !== "todas") && (
          <Button asChild variant="ghost">
            <Link href="/actas">Limpiar</Link>
          </Button>
        )}
      </form>

      <div className="rounded-xl border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>N.º</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead>Persona</TableHead>
              <TableHead>Equipos</TableHead>
              <TableHead>Fecha</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {actas.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">
                  No hay actas{q || type || state !== "todas" ? " con estos filtros" : " todavía"}.
                </TableCell>
              </TableRow>
            )}
            {actas.map((a) => (
              <TableRow key={a.id}>
                <TableCell className="font-mono font-medium whitespace-nowrap">{a.number}</TableCell>
                <TableCell>{ACTA_TYPE_LABEL[a.type]}</TableCell>
                <TableCell>
                  <Link href={`/people/${a.person.id}`} className="hover:underline">
                    {a.person.name}
                  </Link>
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-x-2">
                    {a.items.map(({ item }) => (
                      <Link key={item.id} href={`/items/${item.id}`} className="font-mono text-xs hover:underline">
                        {item.assetTag}
                      </Link>
                    ))}
                  </div>
                </TableCell>
                <TableCell className="whitespace-nowrap">{formatDate(a.issuedAt)}</TableCell>
                <TableCell>
                  <ActaStatusBadge signedAt={a.signedAt?.toISOString() ?? null} />
                </TableCell>
                <TableCell>
                  <ActaLinks acta={toActaRef(a)} isAdmin={isAdmin} compact />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
