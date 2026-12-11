import { NextResponse, type NextRequest } from "next/server";
import { renderActaPdf } from "@/lib/acta-pdf";
import { actaFileName, type ActaSnapshot } from "@/lib/actas";
import { db } from "@/lib/db";
import { disposition, userOrResponse } from "@/lib/route-auth";
import { tryReadStoredFile } from "@/lib/storage";

/** The acta to print and sign, rendered from its frozen snapshot. ?inline=1 opens it in the browser. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await userOrResponse();
  if (auth.response) return auth.response;
  const { id } = await params;

  const acta = await db.acta.findUnique({ where: { id }, include: { person: { select: { name: true } } } });
  if (!acta) return new NextResponse("Acta no encontrada", { status: 404 });
  const company = await db.companySettings.findUnique({ where: { id: 1 }, select: { letterheadPath: true } });

  const pdf = await renderActaPdf(acta.data as unknown as ActaSnapshot, await tryReadStoredFile(company?.letterheadPath));
  const name = actaFileName({ type: acta.type, number: acta.number, personName: acta.person.name }, ".pdf");
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": disposition(req.nextUrl.searchParams.get("inline") ? "inline" : "attachment", name),
      "Cache-Control": "private, no-store",
    },
  });
}
