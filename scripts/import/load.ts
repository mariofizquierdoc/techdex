/**
 * Step 2 of the import: load the reviewed workbook into the database.
 *
 *   npm run import:load -- --dry-run          check everything against a throwaway copy of the database
 *   npm run import:load                       import for real (a backup of the database is made first)
 *
 * Options: --file import/review.xlsx, --user <admin email>, --allow-nonempty.
 */
import { copyFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { readReview } from "./review";

/** Resolves DATABASE_URL (file:./dev.db, relative to prisma/) to a file path. */
function databaseFile(): string {
  if (!process.env.DATABASE_URL) {
    try {
      process.loadEnvFile(".env");
    } catch {
      /* no .env */
    }
  }
  const url = process.env.DATABASE_URL ?? "";
  if (!url.startsWith("file:")) throw new Error(`DATABASE_URL must point to a SQLite file, got "${url}"`);
  const path = url.slice("file:".length).split("?")[0];
  return isAbsolute(path) ? path : resolve("prisma", path);
}

const euros = (cents: number) => (cents / 100).toFixed(2);

async function main() {
  const { values } = parseArgs({
    options: {
      file: { type: "string", default: join("import", "review.xlsx") },
      user: { type: "string" },
      "dry-run": { type: "boolean", default: false },
      "allow-nonempty": { type: "boolean", default: false },
    },
  });
  const dryRun = values["dry-run"]!;
  const reviewPath = resolve(values.file!);
  if (!existsSync(reviewPath)) throw new Error(`${reviewPath} not found. Run npm run import:extract first.`);
  const review = await readReview(reviewPath);

  const dbFile = databaseFile();
  if (!existsSync(dbFile)) throw new Error(`Database ${dbFile} not found. Run the migrations first.`);
  let target = dbFile;
  if (dryRun) {
    // Load into a throwaway copy: the real database is never opened for writing.
    target = join(tmpdir(), `techdex-dry-run-${process.pid}.db`);
    copyFileSync(dbFile, target);
  } else {
    const backup = join(dirname(dbFile), `${new Date().toISOString().replace(/[:.]/g, "-")}-before-import.db.bak`);
    copyFileSync(dbFile, backup);
    console.log(`Backup: ${backup}`);
  }
  // The Prisma client reads DATABASE_URL when it is created, so set it before loading the app code.
  process.env.DATABASE_URL = `file:${target.replaceAll("\\", "/")}`;
  const { loadReview, LoadError } = await import("./loader");
  const { db } = await import("../../src/lib/db");

  try {
    const s = await loadReview(review, { userEmail: values.user, allowNonempty: values["allow-nonempty"] });
    console.log(dryRun ? "\nDRY RUN: nothing was saved. This is what the import would do:\n" : "\nImported:\n");
    console.log(`  People         ${s.people.created} new, ${s.people.updated} updated`);
    console.log(`  Branches       ${s.branches}   Departments ${s.departments}   Locations ${s.locations}   Vendors ${s.vendors}`);
    console.log(`  Items          ${s.items}  (${s.attached} attached to a PC; ${s.skipped} skipped, ${s.merged} merged)`);
    for (const [k, v] of Object.entries(s.itemsByCategory).sort((a, b) => b[1] - a[1])) console.log(`    ${k.padEnd(18)} ${v}`);
    console.log(`  By status      ${Object.entries(s.itemsByStatus).map(([k, v]) => `${k} ${v}`).join(", ")}`);
    console.log(`  Services       ${s.services}  (${Object.entries(s.servicesByType).map(([k, v]) => `${k} ${v}`).join(", ")})`);
    console.log(`  Monthly spend  ${euros(s.monthlyCents)} (active services)`);
    if (s.warnings.length) console.log(`\nWarnings:\n${s.warnings.map((w) => `  - ${w}`).join("\n")}`);
  } catch (e) {
    if (e instanceof LoadError) {
      console.error(`\nNothing was imported. Fix these in ${reviewPath}:\n${e.problems.map((p) => `  - ${p}`).join("\n")}`);
      process.exitCode = 1;
    } else {
      if (!dryRun) console.error("\nThe import stopped part-way. Restore the backup above before trying again.");
      throw e;
    }
  } finally {
    await db.$disconnect();
    if (dryRun) {
      rmSync(target, { force: true });
      rmSync(`${target}-journal`, { force: true });
    }
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
