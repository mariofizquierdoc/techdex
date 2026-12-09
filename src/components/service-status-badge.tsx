import type { ServiceStatus } from "@prisma/client";
import { SERVICE_STATUS_CLASS, SERVICE_STATUS_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";

export function ServiceStatusBadge({ status }: { status: ServiceStatus }) {
  return (
    <span className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", SERVICE_STATUS_CLASS[status])}>
      {SERVICE_STATUS_LABEL[status]}
    </span>
  );
}

/** Small badge next to a renewal date when it is overdue or within 30 days. */
export function RenewalBadge({ state }: { state: "expired" | "soon" | "ok" | null }) {
  if (state === "expired") return <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800 dark:bg-red-950 dark:text-red-300">Vencida</span>;
  if (state === "soon") return <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300">Pronto</span>;
  return null;
}
