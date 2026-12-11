import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/authz";
import { db } from "@/lib/db";
import { formatCents } from "@/lib/format";
import { ITEM_STATUSES, SERVICE_TYPE_LABEL, STATUS_CLASS, STATUS_LABEL } from "@/lib/labels";
import { monthlyCents } from "@/lib/services";
import { timelineInclude, timelineOrder, toTimelineEvent } from "@/lib/timeline";
import { cn } from "@/lib/utils";
import { Timeline } from "./items/[id]/timeline";

export default async function DashboardPage() {
  await requireUser();

  const now = new Date();
  const in90Days = new Date(now.getTime() + 90 * 86_400_000);
  const in30Days = new Date(now.getTime() + 30 * 86_400_000);
  const [byStatus, byCategory, categories, totalValue, people, warrantySoon, recent, activeServices, renewalsSoon, actasPending] = await Promise.all([
    db.item.groupBy({ by: ["status"], _count: true }),
    db.item.groupBy({ by: ["categoryId"], _count: true }),
    db.category.findMany(),
    db.item.aggregate({ _sum: { purchasePriceCents: true }, where: { status: { not: "RETIRED" } } }),
    db.person.count({ where: { active: true } }),
    db.item.count({ where: { status: { not: "RETIRED" }, warrantyExpiresAt: { gte: now, lte: in90Days } } }),
    db.itemEvent.findMany({ orderBy: timelineOrder, take: 8, include: timelineInclude }),
    db.service.findMany({ where: { status: { not: "CANCELLED" } }, select: { type: true, costCents: true, billingMonths: true } }),
    db.service.count({ where: { status: { not: "CANCELLED" }, renewsAt: { lte: in30Days } } }),
    db.acta.count({ where: { signedAt: null } }),
  ]);

  const statusCount = Object.fromEntries(byStatus.map((s) => [s.status, s._count]));
  const total = byStatus.reduce((n, s) => n + s._count, 0);
  const categoryName = Object.fromEntries(categories.map((c) => [c.id, c.name]));
  const categoryRows = byCategory
    .map((c) => ({ name: categoryName[c.categoryId] ?? "?", count: c._count }))
    .sort((a, b) => b.count - a.count);
  const maxCategory = Math.max(1, ...categoryRows.map((c) => c.count));

  const spendByType = new Map<string, number>();
  for (const s of activeServices) {
    const m = monthlyCents(s);
    if (m) spendByType.set(SERVICE_TYPE_LABEL[s.type], (spendByType.get(SERVICE_TYPE_LABEL[s.type]) ?? 0) + m);
  }
  const spendRows = [...spendByType].sort((a, b) => b[1] - a[1]);
  const monthlySpend = spendRows.reduce((n, [, v]) => n + v, 0);

  return (
    <div className="grid gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Inicio</h1>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Stat label="Total de equipos" value={total} href="/items" />
        <Stat label="Personas activas" value={people} href="/people" />
        <Stat label="Valor en servicio" value={formatCents(totalValue._sum.purchasePriceCents ?? 0)} hint="Precio de compra de los equipos no dados de baja" />
        <Stat label="Garantías por vencer" value={warrantySoon} hint="Equipos no dados de baja, próximos 90 días" />
        <Stat label="Servicios por mes" value={formatCents(monthlySpend)} hint="Líneas, contratos y licencias activos" href="/services" />
        <Stat label="Renovaciones pendientes" value={renewalsSoon} hint="Vencidas o en los próximos 30 días" href="/services" />
        <Stat label="Actas pendientes de firma" value={actasPending} hint="Generadas sin copia firmada subida" href="/actas?estado=pendientes" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {ITEM_STATUSES.map((s) => (
          <Card key={s} size="sm">
            <CardContent className="flex items-center justify-between">
              <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", STATUS_CLASS[s])}>{STATUS_LABEL[s]}</span>
              <span className="text-2xl font-semibold tabular-nums">{statusCount[s] ?? 0}</span>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <Card>
          <CardHeader>
            <CardTitle>Equipos por categoría</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            {categoryRows.length === 0 && <p className="text-sm text-muted-foreground">Aún no hay equipos.</p>}
            {categoryRows.map((c) => (
              <div key={c.name} className="grid gap-1 text-sm">
                <div className="flex justify-between">
                  <span>{c.name}</span>
                  <span className="tabular-nums text-muted-foreground">{c.count}</span>
                </div>
                <div className="h-2 rounded-full bg-muted">
                  <div className="h-2 rounded-full bg-primary" style={{ width: `${(c.count / maxCategory) * 100}%` }} />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="lg:row-span-2">
          <CardHeader>
            <CardTitle>Actividad reciente</CardTitle>
          </CardHeader>
          <CardContent>
            <Timeline
              events={recent.map((e) => toTimelineEvent(e, { withItem: true }))}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Gasto mensual en servicios</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm">
            {spendRows.length === 0 && <p className="text-muted-foreground">Aún no hay servicios con precio.</p>}
            {spendRows.map(([type, cents]) => (
              <div key={type} className="flex justify-between">
                <span>{type}</span>
                <span className="tabular-nums">{formatCents(cents)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Stat({ label, value, hint, href }: { label: string; value: React.ReactNode; hint?: string; href?: string }) {
  const body = (
    <Card className={href ? "transition-colors hover:bg-muted/50" : undefined}>
      <CardContent>
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="mt-1 text-3xl font-semibold tabular-nums">{value}</p>
        {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}
