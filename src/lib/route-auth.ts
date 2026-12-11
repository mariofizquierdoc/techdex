import { NextResponse } from "next/server";
import { AuthzError, requireUser } from "./authz";

/** For route handlers: the signed-in user, or a 401 response instead of a thrown error. */
export async function userOrResponse() {
  try {
    return { user: await requireUser() };
  } catch (e) {
    if (e instanceof AuthzError) return { response: new NextResponse(e.message, { status: 401 }) };
    throw e;
  }
}

/** Content-Disposition with an ASCII fallback and the UTF-8 name. */
export function disposition(kind: "inline" | "attachment", fileName: string) {
  const ascii = fileName.normalize("NFD").replace(/[^\x20-\x7e]/g, "").replace(/["\\]/g, "");
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}
