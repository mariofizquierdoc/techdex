/**
 * Step 1 of the import: read the spreadsheets and write a review workbook to edit.
 *
 *   npm run import:extract -- --inventory "<INVENTARIO SISTEMAS.xlsx>" --lines "<Lineas….xlsx>" --people "<people.csv|xlsx>"
 *
 * Writes import/review.xlsx and import/report.md. The import/ folder holds personal data and is
 * git-ignored. Nothing is written to the database.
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
    throw new Error('Usage: npm run import:extract -- --inventory "<file.xlsx>" --lines "<file.xlsx>" [--people "<file.csv|xlsx>"] [--out import] [--force]');
  }
  const outDir = resolve(values.out!);
  const reviewPath = join(outDir, "review.xlsx");
  if (existsSync(reviewPath) && !values.force) {
    throw new Error(`${reviewPath} already exists and may hold your edits. Pass --force to overwrite it.`);
  }

  const [inventory] = await readWorkbook(values.inventory);
  const lineSheets = await readWorkbook(values.lines);
  const people = values.people ? await readPeople(values.people) : [];
  if (!inventory) throw new Error(`${values.inventory} has no sheets`);

  const { review, report } = extract(inventory.rows, lineSheets, people, {
    inventory: basename(values.inventory),
    lines: basename(values.lines),
  });

  mkdirSync(outDir, { recursive: true });
  await writeReview(reviewPath, review);
  writeFileSync(join(outDir, "report.md"), report, "utf8");

  console.log(`${review.items.length} items, ${review.services.length} services, ${review.holders.length} holders, ${review.people.length} people.`);
  console.log(`Review:  ${reviewPath}`);
  console.log(`Report:  ${join(outDir, "report.md")}`);
  console.log("Next: edit the review workbook, then run  npm run import:load -- --dry-run");
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
