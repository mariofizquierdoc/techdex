import { NextResponse, type NextRequest } from "next/server";
import { actaFileName } from "@/lib/actas";
import { db } from "@/lib/db";
import { disposition, userOrResponse } from "@/lib/route-auth";
import { tryReadStoredFile } from "@/lib/storage";

/** The uploaded signed copy: inline by default, ?download=1 to save it. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await userOrResponse();
  if (auth.response) return auth.response;
  const { id } = await params;

  const acta = await db.acta.findUnique({ where: { id }, include: { person: { select: { name: true } } } });
  const bytes = await tryReadStoredFile(acta?.signedPath);
  if (!acta || !bytes) return new NextResponse("Copia firmada no encontrada", { status: 404 });

  const ext = acta.signedMime === "application/pdf" ? ".pdf" : acta.signedMime === "image/png" ? ".png" : ".jpg";
  const name = actaFileName({ type: acta.type, number: acta.number, personName: acta.person.name }, `-firmada${ext}`);
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": acta.signedMime ?? "application/octet-stream",
      "Content-Disposition": disposition(req.nextUrl.searchParams.get("download") ? "attachment" : "inline", name),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
