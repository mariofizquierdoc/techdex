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
import { DetachButton, ItemActions } from "./item-actions";
import { Timeline } from "./timeline";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const item = await db.item.findUnique({ where: { id }, select: { assetTag: true } });
  return { title: item?.assetTag ?? "Item" };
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
      assignments: { where: { endedAt: null }, include: { person: true, department: true, location: locationWithBranch } },
      attachedTo: { select: { id: true, assetTag: true, description: true } },
      contract: { select: { id: true, name: true } },
      attached: { orderBy: { assetTag: "asc" }, include: { category: true } },
      events: { orderBy: timelineOrder, include: timelineInclude },
    },
  });
  if (!item) notFound();
  const current = item.assignments[0] ?? null;

  // Active people with their current title and last assignment location, to prefill the assign dialog.
  const [people, departments, locations, attachTargets, deletable] = await Promise.all([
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
  ]);
  const holderName = current?.person?.name ?? current?.department?.name ?? null;

  const warranty = warrantyState(item.warrantyExpiresAt);
  const specs = specsEntries(item.specs);

  const details: [string, React.ReactNode][] = [
    ["Category", item.category.name],
    ["Brand / model", [item.brand, item.model].filter(Boolean).join(" ") || "—"],
    ["Serial number", item.serialNumber ?? "—"],
    ["Location", locationLabel(item.location) ?? "—"],
    ["Ownership", OWNERSHIP_LABEL[item.ownership]],
    ...(item.contract
      ? ([
          [
            "Contract",
            <Link key="c" href={`/services/${item.contract.id}`} className="hover:underline">
              {item.contract.name}
            </Link>,
          ],
        ] as [string, React.ReactNode][])
      : []),
    ["Purchase date", formatDate(item.purchasedAt)],
    ["Purchase price", formatCents(item.purchasePriceCents)],
    ["Invoice / PO", item.invoiceNumber ?? "—"],
    [
      "Warranty until",
      item.warrantyExpiresAt ? (
        <span className="inline-flex items-center gap-2">
          {formatDate(item.warrantyExpiresAt)}
          {warranty === "expired" && <Badge variant="outline">Expired</Badge>}
          {warranty === "soon" && <Badge variant="secondary">Expiring soon</Badge>}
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
          <ArrowLeftIcon className="size-4" /> All items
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
              <CardTitle>Current assignment</CardTitle>
            </CardHeader>
            <CardContent>
              {current ? (
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                  {current.person ? (
                    <>
                      <dt className="text-muted-foreground">Assignee</dt>
                      <dd>
                        <Link href={`/people/${current.person.id}`} className="font-medium hover:underline">
                          {current.person.name}
                        </Link>
                      </dd>
                      <dt className="text-muted-foreground">Job title</dt>
                      <dd>{current.jobTitle ?? "—"}</dd>
                    </>
                  ) : (
                    <>
                      <dt className="text-muted-foreground">Department</dt>
                      <dd className="font-medium">{current.department?.name ?? "—"}</dd>
                    </>
                  )}
                  <dt className="text-muted-foreground">Location</dt>
                  <dd>{locationLabel(current.location) ?? "—"}</dd>
                  <dt className="text-muted-foreground">Since</dt>
                  <dd>{formatDate(current.startedAt)}</dd>
                </dl>
              ) : (
                <p className="text-sm text-muted-foreground">Not assigned to anyone.</p>
              )}
              {item.attachedTo && (
                <p className="mt-3 text-sm text-muted-foreground">
                  Attached to{" "}
                  <Link href={`/items/${item.attachedTo.id}`} className="font-mono font-medium text-foreground hover:underline">
                    {item.attachedTo.assetTag}
                  </Link>
                  ; it follows that item when it is reassigned, returned or moved.
                </p>
              )}
            </CardContent>
          </Card>

          {item.attached.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Attached items ({item.attached.length})</CardTitle>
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

          <Card>
            <CardHeader>
              <CardTitle>Condition</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm whitespace-pre-wrap">{item.condition || <span className="text-muted-foreground">No notes.</span>}</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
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
            <CardTitle>History</CardTitle>
          </CardHeader>
          <CardContent>
            <Timeline events={item.events.map((e) => toTimelineEvent(e))} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
