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

/** How the company's internal work rules are named wherever the actas cite them. */
export const REGLAMENTO = "Reglamento Interno de Trabajo de MED-EC S.A.";

/** Who damage, loss or theft is reported to besides the Jefe Inmediato, with its preposition ("a Juan", "al departamento"). */
function reportTo(itContact: string | undefined): string {
  return itContact ? `a ${itContact}` : "al departamento de Tecnología";
}

/** Section 4 of the delivery acta. */
export function obligations(itContact: string | undefined): string[] {
  return [
    "Usar los equipos exclusivamente para fines laborales, conforme a las políticas de la empresa, y no para actividades ilegales, contrarias a la ética o no autorizadas.",
    "Cuidar los equipos con la debida diligencia, protegiéndolos de daños, líquidos, temperaturas extremas, caídas, robo y pérdida, tanto dentro como fuera de las instalaciones de la empresa.",
    "No prestar, ceder, vender ni empeñar los equipos a terceros, incluidos familiares u otros compañeros de trabajo, sin autorización escrita.",
    "No abrir, reparar ni modificar el hardware, no instalar software sin licencia o no autorizado, y no desinstalar ni desactivar las herramientas de seguridad instaladas por el departamento de Tecnología.",
    "Proteger la información de la empresa, manteniendo mis contraseñas en reserva, bloqueando el equipo cuando no esté en uso y cumpliendo las políticas de seguridad de la información.",
    `Reportar cualquier daño, falla, pérdida o robo a mi Jefe Inmediato y ${reportTo(itContact)}, dentro de la misma jornada de trabajo en que ocurrió o fue conocido, y presentar la denuncia correspondiente en caso de robo o pérdida.`,
    "Permitir las revisiones, mantenimientos y actualizaciones que la empresa disponga.",
    "Devolver los equipos con todos sus accesorios, en el mismo estado en que los recibí (salvo el desgaste normal por uso adecuado), al terminar la relación laboral, al cambiar de cargo o cuando la empresa lo solicite.",
  ];
}

export type LiabilityClause = { label: string; text: string };

/** Section 5 of the delivery acta, following the Reglamento Interno de Trabajo (article numbers refer to it). */
export function liability(itContact: string | undefined): { intro: string; items: LiabilityClause[] } {
  // A no-break space keeps "Art." on the same line as its number.
  const nbsp = (t: string) => t.replace(/(Arts?\.) (?=\d)/g, "$1\u00a0");
  const items: LiabilityClause[] = [
    {
      label: "Custodia.",
      text: `Soy personalmente responsable de los equipos mientras estén a mi cargo (Art. 91 del ${REGLAMENTO}).`,
    },
    {
      label: "Plazo para reportar.",
      text: `Notificaré toda pérdida, daño o avería a mi Jefe Inmediato y ${reportTo(itContact)} en forma oportuna, dentro de la misma jornada de trabajo en que ocurrió o fue conocida (Art. 92). No informar oportunamente las fallas de los equipos a mi cargo constituye una falta (Art. 83, literal i).`,
    },
    {
      label: "Reparación o reposición.",
      text: "Si los equipos se dañan o se pierden por mi negligencia, mal uso o incumplimiento de las obligaciones de la sección 4, pagaré el costo de su reparación o, si no tienen arreglo o se pierden, su valor al precio que corresponda a la fecha de la pérdida, o los repondré con otros de las mismas características (Arts. 70, 74 y 93).",
    },
    {
      label: "Exclusiones.",
      text: "No seré responsable de las pérdidas o averías producidas por caso fortuito, fuerza mayor, mala calidad o defectos de fábrica, vetustez, ni por el desgaste normal derivado del uso y de la vida útil de cada equipo (Art. 93).",
    },
    {
      label: "Devolución al terminar la relación laboral.",
      text: "Al dejar de laborar en la empresa, sea cual fuere el motivo, devolveré los equipos bajo mi custodia (Art. 81, numeral 35, y Art. 91); si presento mi renuncia, lo haré dentro de los quince días siguientes (Art. 128). Si no los devuelvo, responderé por su valor, que podrá descontarse de mi liquidación siempre que esté justificado documentadamente (Arts. 80 y 91).",
    },
    {
      label: "Consecuencias disciplinarias.",
      text: "El daño a los equipos por negligencia o con intención, y la falta del debido cuidado, pueden constituir falta grave y dar lugar a que la empresa solicite el Visto Bueno, sin perjuicio de la obligación de resarcir el perjuicio (Arts. 83, literal e, y 110).",
    },
  ];
  return {
    intro: nbsp(`De conformidad con el Código del Trabajo (Art. 45, literal b) y el ${REGLAMENTO}, acepto lo siguiente:`),
    items: items.map((c) => ({ ...c, text: nbsp(c.text) })),
  };
}

export const SIGNATURES_INTRO =
  "En constancia de lo anterior, las partes firman la presente acta en dos ejemplares de igual valor, uno para cada parte.";

export const RETURN_NOTE = "La devolución de estos equipos se registra en la correspondiente acta de devolución.";

/** Statement of the return acta. */
export function returnStatement(company: string): string {
  return `Las partes dejan constancia de que el colaborador devuelve a ${company} los equipos detallados a continuación, en el estado indicado para cada uno. Los equipos marcados como no devueltos, o devueltos con daños que excedan el desgaste normal por uso adecuado, se tratarán conforme a los Arts. 91 y 93 del ${REGLAMENTO} y a la sección 5 (Responsabilidad) del acta de entrega.`;
}
