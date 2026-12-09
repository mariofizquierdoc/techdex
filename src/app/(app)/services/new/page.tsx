import { redirect } from "next/navigation";
import { requireUser } from "@/lib/authz";
import { serviceFormOptions } from "@/lib/service-options";
import { createServiceAction } from "../actions";
import { ServiceForm } from "../service-form";

export const metadata = { title: "Nuevo servicio" };

export default async function NewServicePage() {
  const user = await requireUser();
  if (user.role !== "ADMIN") redirect("/services");
  return (
    <div className="mx-auto grid max-w-3xl gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">Nuevo servicio</h1>
      <ServiceForm action={createServiceAction} options={await serviceFormOptions()} cancelHref="/services" />
    </div>
  );
}
