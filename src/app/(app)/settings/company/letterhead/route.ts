import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { userOrResponse } from "@/lib/route-auth";
import { sniffType, tryReadStoredFile } from "@/lib/storage";

/** The letterhead image, for the preview in Configuración › Empresa. */
export async function GET() {
  const auth = await userOrResponse();
  if (auth.response) return auth.response;
  const company = await db.companySettings.findUnique({ where: { id: 1 }, select: { letterheadPath: true } });
  const bytes = await tryReadStoredFile(company?.letterheadPath);
  if (!bytes) return new NextResponse("Sin membrete", { status: 404 });
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": sniffType(bytes)?.mime ?? "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
