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

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await db.person.findUnique({ where: { id }, select: { name: true } });
  return { title: p?.name ?? "Persona" };
}

export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireUser();

  const person = await db.person.findUnique({
    where: { id },
    include: {
      department: true,
      branch: true,
      services: { orderBy: { name: "asc" } },
      assignments: {
        orderBy: { startedAt: "desc" },
        include: { item: { include: { category: true } }, location: true },
      },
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
          {[person.jobTitle, person.department?.name, person.branch?.name, person.email].filter(Boolean).join(" · ")}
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
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {holding.map(({ id, item: i, jobTitle, location }) => (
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
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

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
