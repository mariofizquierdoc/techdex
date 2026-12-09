/**
 * Paso 1 de la importación: lee las hojas de cálculo y escribe un libro de revisión para editar.
 *
 *   npm run import:extract -- --inventory "<INVENTARIO SISTEMAS.xlsx>" --lines "<Lineas….xlsx>" --people "<people.csv|xlsx>"
 *
 * Escribe import/review.xlsx e import/report.md. La carpeta import/ tiene datos personales y git la
 * ignora. No se escribe nada en la base de datos.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { extract, readPeople } from "./extract-core";
import { writeReview } from "./review";
import { readWorkbook } from "./xlsx";

async function main() {
  const { values } = parseArgs({
    options: {
      inventory: { type: "string" },
      lines: { type: "string" },
      people: { type: "string" },
      out: { type: "string", default: "import" },
      force: { type: "boolean", default: false },
    },
  });
  if (!values.inventory || !values.lines) {
    throw new Error('Uso: npm run import:extract -- --inventory "<archivo.xlsx>" --lines "<archivo.xlsx>" [--people "<archivo.csv|xlsx>"] [--out import] [--force]');
  }
  const outDir = resolve(values.out!);
  const reviewPath = join(outDir, "review.xlsx");
  if (existsSync(reviewPath) && !values.force) {
    throw new Error(`${reviewPath} ya existe y puede tener sus cambios. Use --force para sobrescribirlo.`);
  }

  const [inventory] = await readWorkbook(values.inventory);
  const lineSheets = await readWorkbook(values.lines);
  const people = values.people ? await readPeople(values.people) : [];
  if (!inventory) throw new Error(`${values.inventory} no tiene hojas`);

  const { review, report } = extract(inventory.rows, lineSheets, people, {
    inventory: basename(values.inventory),
    lines: basename(values.lines),
  });

  mkdirSync(outDir, { recursive: true });
  await writeReview(reviewPath, review);
  writeFileSync(join(outDir, "report.md"), report, "utf8");

  console.log(`${review.items.length} equipos, ${review.services.length} servicios, ${review.holders.length} responsables, ${review.people.length} personas.`);
  console.log(`Revisión: ${reviewPath}`);
  console.log(`Informe:  ${join(outDir, "report.md")}`);
  console.log("Siguiente: edite el libro de revisión y luego ejecute  npm run import:load -- --dry-run");
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
