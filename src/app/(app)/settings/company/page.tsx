import { redirect } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/authz";
import { db } from "@/lib/db";
import { COMPANY_PLACEHOLDER } from "@/lib/validation";
import { CompanyForm, LetterheadForm } from "./company-form";

export const metadata = { title: "Empresa" };

export default async function CompanyPage() {
  const user = await requireUser();
  if (user.role !== "ADMIN") redirect("/");
  const c = await db.companySettings.findUnique({ where: { id: 1 } });

  return (
    <div className="mx-auto grid max-w-2xl gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Empresa</h1>
        <p className="text-sm text-muted-foreground">Datos que se imprimen en las actas de entrega y devolución de equipos.</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Datos de la empresa</CardTitle>
          {(!c || c.legalName === COMPANY_PLACEHOLDER) && (
            <CardDescription className="text-destructive">Complete la razón social para poder generar actas.</CardDescription>
          )}
        </CardHeader>
        <CardContent>
          <CompanyForm
            company={{
              legalName: c && c.legalName !== COMPANY_PLACEHOLDER ? c.legalName : "",
              ruc: c?.ruc ?? "",
              address: c?.address ?? "",
              city: c?.city ?? "",
              itContact: c?.itContact ?? "",
            }}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Membrete</CardTitle>
          <CardDescription>Fondo de cada página del acta: logotipo arriba y datos de contacto abajo.</CardDescription>
        </CardHeader>
        <CardContent>
          <LetterheadForm hasLetterhead={!!c?.letterheadPath} version={c?.updatedAt.getTime().toString() ?? "0"} />
        </CardContent>
      </Card>
    </div>
  );
}
