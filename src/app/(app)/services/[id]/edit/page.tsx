import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/authz";
import { db } from "@/lib/db";
import { serviceFormOptions } from "@/lib/service-options";
import { specsEntries } from "@/lib/specs";
import { updateServiceAction } from "../../actions";
import { ServiceForm } from "../../service-form";

export const metadata = { title: "Editar servicio" };

export default async function EditServicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  if (user.role !== "ADMIN") redirect(`/services/${id}`);
  const service = await db.service.findUnique({ where: { id } });
  if (!service) notFound();

  return (
    <div className="mx-auto grid max-w-3xl gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">Editar {service.name}</h1>
      <ServiceForm
        isEdit
        action={updateServiceAction.bind(null, service.id)}
        options={await serviceFormOptions(service.id)}
        cancelHref={`/services/${service.id}`}
        defaults={{
          type: service.type,
          name: service.name,
          identifier: service.identifier ?? "",
          vendorId: service.vendorId ?? "",
          parentId: service.parentId ?? "",
          branchId: service.branchId ?? "",
          paymentMethod: service.paymentMethod ?? "",
          details: specsEntries(service.details),
          notes: service.notes ?? "",
        }}
      />
    </div>
  );
}
