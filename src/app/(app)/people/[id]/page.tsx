import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusBadge } from "@/components/status-badge";
import { requireUser } from "@/lib/authz";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { SERVICE_TYPE_LABEL } from "@/lib/labels";
import { ServiceStatusBadge } from "@/components/service-status-badge";
import { timelineInclude, timelineOrder, toTimelineEvent } from "@/lib/timeline";
import { Timeline } from "../../items/[id]/timeline";
import { ActaLinks, ActaStatusBadge, ActaTitle, GenerateActaButton } from "../../actas/acta-controls";
import { actaRefInclude, toActaRef } from "@/lib/acta-refs";
import { ACTA_TYPE_LABEL } from "@/lib/labels";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await db.person.findUnique({ where: { id }, select: { name: true } });
  return { title: p?.name ?? "Persona" };
}

export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const isAdmin = user.role === "ADMIN";

  const person = await db.person.findUnique({
    where: { id },
    include: {
      department: true,
      branch: true,
      services: { orderBy: { name: "asc" } },
      assignments: {
        orderBy: { startedAt: "desc" },
        include: {
          item: { include: { category: true, attachedTo: { select: { assetTag: true } } } },
          location: true,
          actas: { orderBy: { type: "asc" }, select: { id: true, type: true, number: true, signedAt: true } },
        },
      },
      actas: { orderBy: [{ issuedAt: "desc" }, { number: "desc" }], include: actaRefInclude },
      events: { orderBy: timelineOrder, include: timelineInclude },
    },
  });
  if (!person) notFound();
  const holding = person.assignments.filter((a) => !a.endedAt);
  const past = person.assignments.filter((a) => a.endedAt);

  return (
    <div className="grid gap-6">
      <div>
        <Link href="/people" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeftIcon className="size-4" /> Todas las personas
        </Link>
        <div className="mt-2 flex items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">{person.name}</h1>
          {!person.active && <Badge variant="outline">Inactiva</Badge>}
        </div>
        <p className="text-muted-foreground">
          {[person.jobTitle, person.department?.name, person.branch?.name, person.email, person.nationalId && `C.I. ${person.nationalId}`]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Equipos a cargo ({holding.length})</CardTitle>
          </CardHeader>
          <CardContent>
            {holding.length === 0 ? (
              <p className="text-sm text-muted-foreground">No tiene equipos asignados.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Código</TableHead>
                    <TableHead>Equipo</TableHead>
                    <TableHead>Cargo</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead>Acta</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {holding.map(({ id, item: i, jobTitle, location, actas }) => (
                    <TableRow key={id}>
                      <TableCell>
                        <Link href={`/items/${i.id}`} className="font-mono font-medium hover:underline">
                          {i.assetTag}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <div>{[i.brand, i.model].filter(Boolean).join(" ") || i.description}</div>
                        <div className="text-xs text-muted-foreground">{i.category.name}</div>
                      </TableCell>
                      <TableCell>{[jobTitle, location?.name].filter(Boolean).join(" · ") || "—"}</TableCell>
                      <TableCell>
                        <StatusBadge status={i.status} />
                      </TableCell>
                      <TableCell>
                        {i.attachedTo ? (
                          <span className="text-xs text-muted-foreground">Con {i.attachedTo.assetTag}</span>
                        ) : actas[0] ? (
                          <ActaCell acta={actas[0]} />
                        ) : isAdmin ? (
                          <GenerateActaButton assignmentId={id} type="DELIVERY" variant="outline" />
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card className="lg:row-span-2">
          <CardHeader>
            <CardTitle>Historial</CardTitle>
          </CardHeader>
          <CardContent>
            <Timeline events={person.events.map((e) => toTimelineEvent(e, { withItem: true, linkPerson: false }))} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Asignaciones anteriores ({past.length})</CardTitle>
          </CardHeader>
          <CardContent>
            {past.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sin asignaciones anteriores.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Código</TableHead>
                    <TableHead>Periodo</TableHead>
                    <TableHead>Cargo</TableHead>
                    <TableHead>Actas</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {past.map((a) => (
                    <TableRow key={a.id}>
                      <TableCell>
                        <Link href={`/items/${a.item.id}`} className="font-mono font-medium hover:underline">
                          {a.item.assetTag}
                        </Link>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {formatDate(a.startedAt)} – {formatDate(a.endedAt)}
                      </TableCell>
                      <TableCell>{[a.jobTitle, a.location?.name].filter(Boolean).join(" · ") || "—"}</TableCell>
                      <TableCell>
                        <div className="grid gap-1">
                          {a.actas.map((acta) => (
                            <ActaCell key={acta.id} acta={acta} withType />
                          ))}
                          {a.actas.length === 0 && <span className="text-muted-foreground">—</span>}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        {person.actas.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Actas ({person.actas.length})</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 text-sm">
              {person.actas.map((a) => (
                <div key={a.id} className="grid gap-1.5">
                  <ActaTitle acta={toActaRef(a)} />
                  <ActaLinks acta={toActaRef(a)} isAdmin={isAdmin} />
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {person.services.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Servicios a cargo ({person.services.length})</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="grid gap-2 text-sm">
                {person.services.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-2">
                    <span>
                      <Link href={`/services/${s.id}`} className="font-medium hover:underline">
                        {s.name}
                      </Link>{" "}
                      <span className="text-muted-foreground">{[SERVICE_TYPE_LABEL[s.type], s.identifier].filter(Boolean).join(" · ")}</span>
                    </span>
                    <ServiceStatusBadge status={s.status} />
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

/** Compact acta status for a table cell; the full controls are in the Actas card. */
function ActaCell({
  acta,
  withType = false,
}: {
  acta: { id: string; type: "DELIVERY" | "RETURN"; number: string; signedAt: Date | null };
  withType?: boolean;
}) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 whitespace-nowrap">
      {withType && <span className="text-xs text-muted-foreground">{ACTA_TYPE_LABEL[acta.type]}</span>}
      <a
        href={acta.signedAt ? `/actas/${acta.id}/firmada` : `/actas/${acta.id}/pdf`}
        target={acta.signedAt ? "_blank" : undefined}
        rel="noopener"
        className="font-mono text-xs hover:underline"
      >
        {acta.number}
      </a>
      <ActaStatusBadge signedAt={acta.signedAt?.toISOString() ?? null} />
    </span>
  );
}
