import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/status-badge";
import { requireUser } from "@/lib/authz";
import { db } from "@/lib/db";
import { formatCents, formatDate } from "@/lib/format";
import { canDeleteItem } from "@/lib/inventory";
import { OWNERSHIP_LABEL, locationLabel, locationWithBranch } from "@/lib/labels";
import { specsEntries, warrantyState } from "@/lib/specs";
import { timelineInclude, timelineOrder, toTimelineEvent } from "@/lib/timeline";
import { ActaLinks, ActaTitle, GenerateActaButton } from "../../actas/acta-controls";
import { actaRefInclude, toActaRef } from "@/lib/acta-refs";
import { DetachButton, ItemActions } from "./item-actions";
import { Timeline } from "./timeline";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const item = await db.item.findUnique({ where: { id }, select: { assetTag: true } });
  return { title: item?.assetTag ?? "Equipo" };
}

export default async function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const isAdmin = user.role === "ADMIN";

  const item = await db.item.findUnique({
    where: { id },
    include: {
      category: true,
      location: locationWithBranch,
      assignments: {
        where: { endedAt: null },
        include: { person: true, department: true, location: locationWithBranch, actas: { where: { type: "DELIVERY" }, include: actaRefInclude } },
      },
      attachedTo: { select: { id: true, assetTag: true, description: true } },
      contract: { select: { id: true, name: true } },
      attached: { orderBy: { assetTag: "asc" }, include: { category: true } },
      events: { orderBy: timelineOrder, include: timelineInclude },
    },
  });
  if (!item) notFound();
  const current = item.assignments[0] ?? null;

  // Active people with their current title and last assignment location, to prefill the assign dialog.
  const [people, departments, locations, attachTargets, deletable, actas, returnable] = await Promise.all([
    isAdmin
      ? db.person.findMany({
          where: { active: true },
          orderBy: { name: "asc" },
          include: { assignments: { orderBy: { startedAt: "desc" }, take: 1, select: { locationId: true } } },
        })
      : [],
    isAdmin ? db.department.findMany({ orderBy: { name: "asc" } }) : [],
    isAdmin ? db.location.findMany({ ...locationWithBranch, orderBy: [{ branch: { name: "asc" } }, { name: "asc" }] }) : [],
    // Items this one could be attached to: not retired, not attached themselves, not this item.
    isAdmin && !item.attachedToId && item.attached.length === 0 && item.status !== "RETIRED"
      ? db.item.findMany({
          where: { id: { not: item.id }, attachedToId: null, status: { not: "RETIRED" } },
          orderBy: { assetTag: "asc" },
          select: { id: true, assetTag: true, description: true },
        })
      : [],
    isAdmin ? canDeleteItem(item.id) : false,
    // Every acta that lists this item, including those of the PC it is linked to.
    db.acta.findMany({
      where: { items: { some: { itemId: id } } },
      orderBy: [{ issuedAt: "desc" }, { number: "desc" }],
      include: { ...actaRefInclude, person: { select: { id: true, name: true } } },
    }),
    // Recent ended hand-overs to a person, newest first, to offer their missing return actas.
    isAdmin && !item.attachedToId
      ? db.assignment.findMany({
          where: { itemId: id, endedAt: { not: null }, personId: { not: null } },
          orderBy: { endedAt: "desc" },
          take: 10,
          include: { person: { select: { name: true } }, actas: { select: { type: true } } },
        })
      : [],
  ]);
  const deliveryActa = current?.actas[0] ?? null;
  // A return acta is missing for the latest ended hand-over, or for an older one that has a delivery acta;
  // older hand-overs from before actas existed are left alone.
  const returnCandidates = returnable.filter(
    (a, i) => !a.actas.some((x) => x.type === "RETURN") && (i === 0 || a.actas.some((x) => x.type === "DELIVERY")),
  );
  const holderName = current?.person?.name ?? current?.department?.name ?? null;

  const warranty = warrantyState(item.warrantyExpiresAt);
  const specs = specsEntries(item.specs);

  const details: [string, React.ReactNode][] = [
    ["Categoría", item.category.name],
    ["Marca / modelo", [item.brand, item.model].filter(Boolean).join(" ") || "—"],
    ["N.º de serie", item.serialNumber ?? "—"],
    ["Ubicación", locationLabel(item.location) ?? "—"],
    ["Propiedad", OWNERSHIP_LABEL[item.ownership]],
    ...(item.contract
      ? ([
          [
            "Contrato",
            <Link key="c" href={`/services/${item.contract.id}`} className="hover:underline">
              {item.contract.name}
            </Link>,
          ],
        ] as [string, React.ReactNode][])
      : []),
    ["Fecha de compra", formatDate(item.purchasedAt)],
    ["Precio de compra", formatCents(item.purchasePriceCents)],
    ["Factura / OC", item.invoiceNumber ?? "—"],
    [
      "Garantía hasta",
      item.warrantyExpiresAt ? (
        <span className="inline-flex items-center gap-2">
          {formatDate(item.warrantyExpiresAt)}
          {warranty === "expired" && <Badge variant="outline">Vencida</Badge>}
          {warranty === "soon" && <Badge variant="secondary">Vence pronto</Badge>}
        </span>
      ) : (
        "—"
      ),
    ],
    ...specs,
  ];

  return (
    <div className="grid gap-6">
      <div>
        <Link href="/items" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeftIcon className="size-4" /> Todos los equipos
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-mono text-2xl font-semibold tracking-tight">{item.assetTag}</h1>
              <StatusBadge status={item.status} />
            </div>
            <p className="text-muted-foreground">{item.description}</p>
          </div>
          {isAdmin && (
            <ItemActions
              item={{
                id: item.id,
                assetTag: item.assetTag,
                status: item.status,
                assigneeName: holderName,
                locationId: item.locationId,
                attached: !!item.attachedToId,
                deletable,
              }}
              departments={departments.map((d) => ({ id: d.id, name: d.name }))}
              attachTargets={attachTargets.map((t) => ({ id: t.id, name: `${t.assetTag} · ${t.description}` }))}
              people={people.map((p) => ({
                id: p.id,
                name: p.name,
                jobTitle: p.jobTitle ?? "",
                locationId: p.assignments[0]?.locationId ?? "",
              }))}
              locations={locations.map((l) => ({ id: l.id, name: locationLabel(l)! }))}
            />
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <div className="grid content-start gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Asignación actual</CardTitle>
            </CardHeader>
            <CardContent>
              {current ? (
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                  {current.person ? (
                    <>
                      <dt className="text-muted-foreground">Responsable</dt>
                      <dd>
                        <Link href={`/people/${current.person.id}`} className="font-medium hover:underline">
                          {current.person.name}
                        </Link>
                      </dd>
                      <dt className="text-muted-foreground">Cargo</dt>
                      <dd>{current.jobTitle ?? "—"}</dd>
                    </>
                  ) : (
                    <>
                      <dt className="text-muted-foreground">Departamento</dt>
                      <dd className="font-medium">{current.department?.name ?? "—"}</dd>
                    </>
                  )}
                  <dt className="text-muted-foreground">Ubicación</dt>
                  <dd>{locationLabel(current.location) ?? "—"}</dd>
                  <dt className="text-muted-foreground">Desde</dt>
                  <dd>{formatDate(current.startedAt)}</dd>
                  {current.person && !item.attachedToId && (
                    <>
                      <dt className="text-muted-foreground">Acta de entrega</dt>
                      <dd>
                        {deliveryActa ? (
                          <div className="grid gap-1.5">
                            <span className="font-mono text-xs">{deliveryActa.number}</span>
                            <ActaLinks acta={toActaRef(deliveryActa)} isAdmin={isAdmin} />
                          </div>
                        ) : isAdmin ? (
                          <GenerateActaButton assignmentId={current.id} type="DELIVERY" />
                        ) : (
                          <span className="text-muted-foreground">Sin generar</span>
                        )}
                      </dd>
                    </>
                  )}
                </dl>
              ) : (
                <p className="text-sm text-muted-foreground">No está asignado a nadie.</p>
              )}
              {item.attachedTo && (
                <p className="mt-3 text-sm text-muted-foreground">
                  Vinculado a{" "}
                  <Link href={`/items/${item.attachedTo.id}`} className="font-mono font-medium text-foreground hover:underline">
                    {item.attachedTo.assetTag}
                  </Link>
                  ; lo acompaña cuando se reasigna, devuelve o mueve, y figura en sus actas.
                </p>
              )}
            </CardContent>
          </Card>

          {item.attached.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Equipos vinculados ({item.attached.length})</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="grid gap-2 text-sm">
                  {item.attached.map((a) => (
                    <li key={a.id} className="flex items-center justify-between gap-2">
                      <span>
                        <Link href={`/items/${a.id}`} className="font-mono font-medium hover:underline">
                          {a.assetTag}
                        </Link>{" "}
                        <span className="text-muted-foreground">
                          {a.category.name} · {[a.brand, a.model].filter(Boolean).join(" ") || a.description}
                        </span>
                      </span>
                      {isAdmin && <DetachButton itemId={a.id} assetTag={a.assetTag} />}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          {(actas.length > 0 || returnCandidates.length > 0) && (
            <Card>
              <CardHeader>
                <CardTitle>Actas</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4 text-sm">
                {returnCandidates.map((a) => (
                  <div key={a.id} className="grid gap-1.5 rounded-lg border border-dashed p-3">
                    <p>
                      Devuelto por <span className="font-medium">{a.person?.name}</span> el {formatDate(a.endedAt)}; falta el acta de
                      devolución.
                    </p>
                    <div>
                      <GenerateActaButton assignmentId={a.id} type="RETURN" variant="outline" />
                    </div>
                  </div>
                ))}
                {actas.map((a) => (
                  <div key={a.id} className="grid gap-1.5">
                    <p>
                      <ActaTitle acta={toActaRef(a)} />
                      <span className="text-muted-foreground"> · </span>
                      <Link href={`/people/${a.person.id}`} className="hover:underline">
                        {a.person.name}
                      </Link>
                    </p>
                    <ActaLinks acta={toActaRef(a)} isAdmin={isAdmin} />
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Condición</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm whitespace-pre-wrap">{item.condition || <span className="text-muted-foreground">Sin notas.</span>}</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Detalles</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                {details.map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Historial</CardTitle>
          </CardHeader>
          <CardContent>
            <Timeline events={item.events.map((e) => toTimelineEvent(e))} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
