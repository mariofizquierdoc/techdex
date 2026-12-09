import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { RenewalBadge, ServiceStatusBadge } from "@/components/service-status-badge";
import { StatusBadge } from "@/components/status-badge";
import { requireUser } from "@/lib/authz";
import { db } from "@/lib/db";
import { formatCents, formatDate } from "@/lib/format";
import { SERVICE_TYPE_LABEL, billingLabel } from "@/lib/labels";
import { canDeleteService, monthlyCents, renewalState } from "@/lib/services";
import { specsEntries } from "@/lib/specs";
import { ServiceActions } from "./service-actions";
import { ServiceTimeline } from "./service-timeline";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await db.service.findUnique({ where: { id }, select: { name: true } });
  return { title: s?.name ?? "Servicio" };
}

export default async function ServicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const isAdmin = user.role === "ADMIN";

  const service = await db.service.findUnique({
    where: { id },
    include: {
      vendor: true,
      branch: true,
      person: true,
      department: true,
      parent: { select: { id: true, name: true } },
      children: { orderBy: { name: "asc" }, include: { person: true, department: true } },
      items: { orderBy: { assetTag: "asc" }, select: { id: true, assetTag: true, description: true, status: true } },
      events: {
        orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
        include: { person: { select: { id: true, name: true } }, department: true, createdBy: { select: { name: true } } },
      },
    },
  });
  if (!service) notFound();

  const [people, departments, deletable] = await Promise.all([
    isAdmin ? db.person.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
    isAdmin ? db.department.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
    isAdmin ? canDeleteService(service.id) : false,
  ]);

  const monthly = monthlyCents(service);
  const details: [string, React.ReactNode][] = [
    ["Tipo", SERVICE_TYPE_LABEL[service.type]],
    ["Número / identificador", service.identifier ?? "—"],
    ["Proveedor", service.vendor?.name ?? "—"],
    [
      "Parte del contrato",
      service.parent ? (
        <Link href={`/services/${service.parent.id}`} className="hover:underline">
          {service.parent.name}
        </Link>
      ) : (
        "—"
      ),
    ],
    [
      "A cargo de",
      service.person ? (
        <Link href={`/people/${service.person.id}`} className="font-medium hover:underline">
          {service.person.name}
        </Link>
      ) : (
        (service.department?.name ?? "—")
      ),
    ],
    ["Sucursal", service.branch?.name ?? "—"],
    ["Precio", service.costCents != null ? `${formatCents(service.costCents)} · ${billingLabel(service.billingMonths)}` : "—"],
    ["Al mes", monthly != null ? formatCents(monthly) : "—"],
    [
      "Próxima renovación",
      <span key="r" className="inline-flex items-center gap-2">
        {formatDate(service.renewsAt)}
        {service.status !== "CANCELLED" && <RenewalBadge state={renewalState(service.renewsAt)} />}
      </span>,
    ],
    ["Forma de pago", service.paymentMethod ?? "—"],
    ...specsEntries(service.details),
  ];

  return (
    <div className="grid gap-6">
      <div>
        <Link href="/services" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeftIcon className="size-4" /> Todos los servicios
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">{service.name}</h1>
              <ServiceStatusBadge status={service.status} />
            </div>
            <p className="text-muted-foreground">{[SERVICE_TYPE_LABEL[service.type], service.identifier].filter(Boolean).join(" · ")}</p>
          </div>
          {isAdmin && (
            <ServiceActions
              service={{
                id: service.id,
                name: service.name,
                status: service.status,
                personId: service.personId,
                departmentId: service.departmentId,
                cost: service.costCents != null ? (service.costCents / 100).toFixed(2) : "",
                billingMonths: service.billingMonths,
                hasChildren: service.children.length > 0,
                deletable,
              }}
              people={people}
              departments={departments}
            />
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <div className="grid content-start gap-6">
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
              {service.notes && <p className="mt-4 text-sm whitespace-pre-wrap">{service.notes}</p>}
            </CardContent>
          </Card>

          {service.children.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>En este contrato ({service.children.length})</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="grid gap-2 text-sm">
                  {service.children.map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-2">
                      <span>
                        <Link href={`/services/${c.id}`} className="font-medium hover:underline">
                          {c.name}
                        </Link>{" "}
                        <span className="text-muted-foreground">
                          {[c.identifier, c.person?.name ?? c.department?.name, c.costCents != null && formatCents(c.costCents)]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                      <ServiceStatusBadge status={c.status} />
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          {service.items.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Equipos de este contrato ({service.items.length})</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="grid gap-2 text-sm">
                  {service.items.map((i) => (
                    <li key={i.id} className="flex items-center justify-between gap-2">
                      <span>
                        <Link href={`/items/${i.id}`} className="font-mono font-medium hover:underline">
                          {i.assetTag}
                        </Link>{" "}
                        <span className="text-muted-foreground">{i.description}</span>
                      </span>
                      <StatusBadge status={i.status} />
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Historial</CardTitle>
          </CardHeader>
          <CardContent>
            <ServiceTimeline
              events={service.events.map((e) => ({
                id: e.id,
                type: e.type,
                occurredAt: e.occurredAt,
                person: e.person,
                department: e.department?.name ?? null,
                costCents: e.costCents,
                billingMonths: e.billingMonths,
                renewsAt: e.renewsAt,
                fromStatus: e.fromStatus,
                toStatus: e.toStatus,
                notes: e.notes,
                createdBy: e.createdBy.name,
              }))}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
