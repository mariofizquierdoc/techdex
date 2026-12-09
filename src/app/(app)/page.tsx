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
  const [byStatus, byCategory, categories, totalValue, people, warrantySoon, recent, activeServices, renewalsSoon] = await Promise.all([
    db.item.groupBy({ by: ["status"], _count: true }),
    db.item.groupBy({ by: ["categoryId"], _count: true }),
    db.category.findMany(),
    db.item.aggregate({ _sum: { purchasePriceCents: true }, where: { status: { not: "RETIRED" } } }),
    db.person.count({ where: { active: true } }),
    db.item.count({ where: { status: { not: "RETIRED" }, warrantyExpiresAt: { gte: now, lte: in90Days } } }),
    db.itemEvent.findMany({ orderBy: timelineOrder, take: 8, include: timelineInclude }),
    db.service.findMany({ where: { status: { not: "CANCELLED" } }, select: { type: true, costCents: true, billingMonths: true } }),
    db.service.count({ where: { status: { not: "CANCELLED" }, renewsAt: { lte: in30Days } } }),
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
      <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Stat label="Total items" value={total} href="/items" />
        <Stat label="Active people" value={people} href="/people" />
        <Stat label="Value in service" value={formatCents(totalValue._sum.purchasePriceCents ?? 0)} hint="Purchase price of non-retired items" />
        <Stat label="Warranties expiring" value={warrantySoon} hint="Non-retired items, next 90 days" />
        <Stat label="Services per month" value={formatCents(monthlySpend)} hint="Active lines, contracts and licences" href="/services" />
        <Stat label="Renewals due" value={renewalsSoon} hint="Overdue or within 30 days" href="/services" />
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
            <CardTitle>Items by category</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            {categoryRows.length === 0 && <p className="text-sm text-muted-foreground">No items yet.</p>}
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
            <CardTitle>Recent activity</CardTitle>
          </CardHeader>
          <CardContent>
            <Timeline
              events={recent.map((e) => toTimelineEvent(e, { withItem: true }))}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Monthly service spend</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm">
            {spendRows.length === 0 && <p className="text-muted-foreground">No priced services yet.</p>}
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
