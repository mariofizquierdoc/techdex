import { describe, expect, it } from "vitest";
import { REGLAMENTO, liability, obligations, returnStatement } from "./acta-text";

describe("acta wording and the Reglamento Interno de Trabajo", () => {
  it("names the Reglamento in full", () => {
    expect(REGLAMENTO).toBe("Reglamento Interno de Trabajo de MED-EC S.A.");
  });

  it("section 5 cites the Reglamento and an article in every clause", () => {
    const { intro, items } = liability(undefined);
    expect(intro).toContain(REGLAMENTO);
    expect(items).toHaveLength(6);
    for (const c of items) expect(c.text).toMatch(/Arts?\. \d+/);
  });

  it("section 5 states the Art. 93 exclusions and the Art. 92 deadline", () => {
    const text = liability(undefined).items.map((c) => c.text).join(" ");
    for (const term of ["caso fortuito", "fuerza mayor", "mala calidad", "vetustez", "desgaste normal", "vida útil"]) {
      expect(text).toContain(term);
    }
    expect(text).toContain("dentro de la misma jornada de trabajo");
  });

  it("reports to the IT contact, or to the Tecnología department when none is set", () => {
    const deadline = (it: string | undefined) => liability(it).items.find((c) => c.label.startsWith("Plazo"))!.text;
    expect(deadline(undefined)).toContain("Jefe Inmediato y al departamento de Tecnología");
    expect(deadline("Juan Pérez (TI)")).toContain("Jefe Inmediato y a Juan Pérez (TI)");
    expect(obligations(undefined).join(" ")).toContain("Jefe Inmediato y al departamento de Tecnología");
    expect(obligations("Juan Pérez (TI)").join(" ")).toContain("Jefe Inmediato y a Juan Pérez (TI)");
  });

  it("section 4 uses the same-workday deadline, not 24 hours", () => {
    const text = obligations(undefined).join(" ");
    expect(text).not.toContain("24 horas");
    expect(text).toContain("dentro de la misma jornada de trabajo");
  });

  it("the return acta cites the Reglamento", () => {
    expect(returnStatement("MED-EC S.A.")).toContain(REGLAMENTO);
  });
});
