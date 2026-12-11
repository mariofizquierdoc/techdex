import type { Acta, Assignment } from "@prisma/client";

/** Serializable acta summary for the client controls (see ActaRef in src/app/(app)/actas/acta-controls.tsx). */
export function toActaRef(acta: Pick<Acta, "id" | "type" | "number" | "issuedAt" | "signedAt" | "assignmentId"> & { assignment: Pick<Assignment, "endedAt"> }) {
  return {
    id: acta.id,
    type: acta.type,
    number: acta.number,
    issuedAt: acta.issuedAt.toISOString(),
    signedAt: acta.signedAt?.toISOString() ?? null,
    assignmentId: acta.assignmentId,
    assignmentOpen: acta.assignment.endedAt === null,
  };
}

/** Include for queries that feed toActaRef. */
export const actaRefInclude = { assignment: { select: { endedAt: true } } } as const;
