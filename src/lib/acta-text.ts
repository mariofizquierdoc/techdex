import type { Ownership } from "@prisma/client";

/**
 * The legal wording printed on actas, in one place so HR or legal can review and adjust it. Changing it only
 * affects actas downloaded afterwards; the data on each acta is frozen, the wording is not.
 */

/** How the company holds the equipment, for "… hace entrega del siguiente equipo …". */
export function holdingPhrase(ownerships: Ownership[]): string {
  if (ownerships.every((o) => o === "OWNED")) return "de su propiedad";
  if (ownerships.every((o) => o !== "OWNED")) return "bajo su custodia (arrendado o tercerizado)";
  return "de su propiedad o bajo su custodia";
}

/** Section 3 of the delivery acta. */
export function deliveryDeclaration(company: string): string[] {
  return [
    `Yo, el colaborador abajo firmante, declaro que en la fecha indicada recibí de ${company} los equipos detallados en la sección 2. Confirmo que los revisé y que me fueron entregados completos, en buen estado físico y en perfecto funcionamiento, salvo lo registrado en las observaciones.`,
    `Reconozco que estos equipos son y seguirán siendo propiedad de ${company} o de quien se los arrienda, que constituyen un activo asignado a mí únicamente para el cumplimiento de mis funciones, y que su entrega no me transfiere la propiedad de ninguna forma.`,
  ];
}

/** Section 4 of the delivery acta. */
export function obligations(itContact: string | undefined): string[] {
  const reportTo = itContact ? itContact : "el departamento de Tecnología";
  return [
    "Usar los equipos exclusivamente para fines laborales, conforme a las políticas de la empresa, y no para actividades ilegales, contrarias a la ética o no autorizadas.",
    "Cuidar los equipos con la debida diligencia, protegiéndolos de daños, líquidos, temperaturas extremas, caídas, robo y pérdida, tanto dentro como fuera de las instalaciones de la empresa.",
    "No prestar, ceder, vender ni empeñar los equipos a terceros, incluidos familiares u otros compañeros de trabajo, sin autorización escrita.",
    "No abrir, reparar ni modificar el hardware, no instalar software sin licencia o no autorizado, y no desinstalar ni desactivar las herramientas de seguridad instaladas por el departamento de Tecnología.",
    "Proteger la información de la empresa, manteniendo mis contraseñas en reserva, bloqueando el equipo cuando no esté en uso y cumpliendo las políticas de seguridad de la información.",
    `Reportar de inmediato (dentro de las 24 horas) cualquier daño, falla, pérdida o robo a ${reportTo}, y presentar la denuncia correspondiente en caso de robo o pérdida.`,
    "Permitir las revisiones, mantenimientos y actualizaciones que la empresa disponga.",
    "Devolver los equipos con todos sus accesorios, en el mismo estado en que los recibí (salvo el desgaste normal por uso adecuado), al terminar la relación laboral, al cambiar de cargo o cuando la empresa lo solicite.",
  ];
}

/** Section 5 of the delivery acta. */
export const LIABILITY =
  "Entiendo que soy responsable de la custodia y el buen uso de los equipos. En caso de daño, pérdida o robo ocasionado por negligencia, mal uso o incumplimiento de las obligaciones anteriores, la empresa podrá exigirme el costo de la reparación o reposición, de acuerdo con el Código del Trabajo y el Reglamento Interno de la empresa. No seré responsable por el desgaste normal derivado del uso adecuado ni por defectos de fábrica.";

export const SIGNATURES_INTRO =
  "En constancia de lo anterior, las partes firman la presente acta en dos ejemplares de igual valor, uno para cada parte.";

export const RETURN_NOTE = "La devolución de estos equipos se registra en la correspondiente acta de devolución.";

/** Statement of the return acta. */
export function returnStatement(company: string): string {
  return `Las partes dejan constancia de que el colaborador devuelve a ${company} los equipos detallados a continuación, en el estado indicado para cada uno. Los equipos marcados como no devueltos, o devueltos con daños que excedan el desgaste normal por uso adecuado, se tratarán conforme a la sección de responsabilidad del acta de entrega.`;
}
