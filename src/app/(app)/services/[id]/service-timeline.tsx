import Link from "next/link";
import type { ServiceEventType, ServiceStatus } from "@prisma/client";
import {
  ArrowRightLeftIcon,
  CalendarSyncIcon,
  CircleDollarSignIcon,
  FileInputIcon,
  PlusCircleIcon,
  StickyNoteIcon,
  UserCheckIcon,
  type LucideIcon,
} from "lucide-react";
import { formatCents, formatDate } from "@/lib/format";
import { SERVICE_EVENT_LABEL, SERVICE_STATUS_LABEL, billingLabel } from "@/lib/labels";
import { cn } from "@/lib/utils";

export type ServiceTimelineEvent = {
  id: string;
  type: ServiceEventType;
  occurredAt: Date;
  person: { id: string; name: string } | null;
  department: string | null;
  costCents: number | null;
  billingMonths: number | null;
  renewsAt: Date | null;
  fromStatus: ServiceStatus | null;
  toStatus: ServiceStatus | null;
  notes: string | null;
  createdBy: string;
};

const ICON: Record<ServiceEventType, LucideIcon> = {
  CREATED: PlusCircleIcon,
  IMPORTED: FileInputIcon,
  HOLDER_CHANGED: UserCheckIcon,
  COST_CHANGED: CircleDollarSignIcon,
  RENEWED: CalendarSyncIcon,
  STATUS_CHANGED: ArrowRightLeftIcon,
  NOTE: StickyNoteIcon,
};

const TONE: Record<ServiceEventType, string> = {
  CREATED: "bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300",
  IMPORTED: "bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300",
  HOLDER_CHANGED: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
  COST_CHANGED: "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
  RENEWED: "bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300",
  STATUS_CHANGED: "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
  NOTE: "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
};

const price = (e: ServiceTimelineEvent) =>
  e.costCents != null ? `${formatCents(e.costCents)} ${billingLabel(e.billingMonths).toLowerCase()}` : "sin precio";

function Holder({ e }: { e: ServiceTimelineEvent }) {
  if (e.person) {
    return (
      <Link href={`/people/${e.person.id}`} className="font-medium hover:underline">
        {e.person.name}
      </Link>
    );
  }
  return e.department ? <span className="font-medium">{e.department}</span> : <>nadie</>;
}

function headline(e: ServiceTimelineEvent) {
  switch (e.type) {
    case "CREATED":
    case "IMPORTED":
      return (
        <>
          {SERVICE_EVENT_LABEL[e.type]} · {price(e)}
          {(e.person || e.department) && (
            <>
              {" "}· a cargo de <Holder e={e} />
            </>
          )}
        </>
      );
    case "HOLDER_CHANGED":
      return (
        <>
          Ahora a cargo de <Holder e={e} />
        </>
      );
    case "COST_CHANGED":
      return <>Precio cambiado a {price(e)}</>;
    case "RENEWED":
      return <>Renovado · próxima renovación {formatDate(e.renewsAt)}</>;
    case "STATUS_CHANGED":
      return (
        <>
          {e.fromStatus ? SERVICE_STATUS_LABEL[e.fromStatus] : "?"} → {e.toStatus ? SERVICE_STATUS_LABEL[e.toStatus] : "?"}
        </>
      );
    default:
      return SERVICE_EVENT_LABEL[e.type];
  }
}

export function ServiceTimeline({ events }: { events: ServiceTimelineEvent[] }) {
  if (events.length === 0) return <p className="text-sm text-muted-foreground">Aún no hay historial.</p>;
  return (
    <ol className="relative grid gap-5">
      <span className="absolute top-2 bottom-2 left-4 w-px bg-border" aria-hidden />
      {events.map((e) => {
        const Icon = ICON[e.type];
        return (
          <li key={e.id} className="relative flex gap-3">
            <span className={cn("z-10 flex size-8 shrink-0 items-center justify-center rounded-full ring-4 ring-card", TONE[e.type])}>
              <Icon className="size-4" />
            </span>
            <div className="min-w-0 flex-1 pt-1 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <p>{headline(e)}</p>
                <time className="text-xs whitespace-nowrap text-muted-foreground">{formatDate(e.occurredAt)}</time>
              </div>
              {e.notes && <p className="mt-1 whitespace-pre-wrap">{e.notes}</p>}
              <p className="mt-1 text-xs text-muted-foreground">Registrado por {e.createdBy}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
