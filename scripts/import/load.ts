/**
 * Paso 2 de la importación: carga el libro revisado en la base de datos.
 *
 *   npm run import:load -- --dry-run          lo revisa todo contra una copia desechable de la base de datos
 *   npm run import:load                       importa de verdad (antes se respalda la base de datos)
 *
 * Opciones: --file import/review.xlsx, --user <correo del administrador>, --allow-nonempty.
 */
import { copyFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { readReview } from "./review";

/** Convierte DATABASE_URL (file:./dev.db, relativa a prisma/) en una ruta de archivo. */
function databaseFile(): string {
  if (!process.env.DATABASE_URL) {
    try {
      process.loadEnvFile(".env");
    } catch {
      /* no .env */
    }
  }
  const url = process.env.DATABASE_URL ?? "";
  if (!url.startsWith("file:")) throw new Error(`DATABASE_URL debe apuntar a un archivo SQLite; se recibió "${url}"`);
  const path = url.slice("file:".length).split("?")[0];
  return isAbsolute(path) ? path : resolve("prisma", path);
}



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
  if (!existsSync(reviewPath)) throw new Error(`No se encontró ${reviewPath}. Ejecute primero npm run import:extract.`);
  const review = await readReview(reviewPath);

  const dbFile = databaseFile();
  if (!existsSync(dbFile)) throw new Error(`No se encontró la base de datos ${dbFile}. Ejecute primero las migraciones.`);
  let target = dbFile;
  if (dryRun) {
    // Load into a throwaway copy: the real database is never opened for writing.
    target = join(tmpdir(), `techdex-dry-run-${process.pid}.db`);
    copyFileSync(dbFile, target);
  } else {
    const backup = join(dirname(dbFile), `${new Date().toISOString().replace(/[:.]/g, "-")}-before-import.db.bak`);
    copyFileSync(dbFile, backup);
    console.log(`Respaldo: ${backup}`);
  }
  // The Prisma client reads DATABASE_URL when it is created, so set it before loading the app code.
  process.env.DATABASE_URL = `file:${target.replaceAll("\\", "/")}`;
  const { loadReview, LoadError } = await import("./loader");
  const { db } = await import("../../src/lib/db");
  const { formatCents } = await import("../../src/lib/format");
  const { SERVICE_TYPE_LABEL, STATUS_LABEL } = await import("../../src/lib/labels");

  try {
    const s = await loadReview(review, { userEmail: values.user, allowNonempty: values["allow-nonempty"] });
    console.log(dryRun ? "\nSIMULACRO: no se guardó nada. Esto es lo que haría la importación:\n" : "\nImportado:\n");
    console.log(`  Personas       ${s.people.created} nuevas, ${s.people.updated} actualizadas`);
    console.log(`  Sucursales     ${s.branches}   Departamentos ${s.departments}   Ubicaciones ${s.locations}   Proveedores ${s.vendors}`);
    console.log(`  Equipos        ${s.items}  (${s.attached} vinculados a un PC; ${s.skipped} omitidos, ${s.merged} unidos)`);
    for (const [k, v] of Object.entries(s.itemsByCategory).sort((a, b) => b[1] - a[1])) console.log(`    ${k.padEnd(18)} ${v}`);
    console.log(`  Por estado     ${Object.entries(s.itemsByStatus).map(([k, v]) => `${STATUS_LABEL[k as keyof typeof STATUS_LABEL] ?? k} ${v}`).join(", ")}`);
    console.log(`  Servicios      ${s.services}  (${Object.entries(s.servicesByType).map(([k, v]) => `${SERVICE_TYPE_LABEL[k as keyof typeof SERVICE_TYPE_LABEL] ?? k} ${v}`).join(", ")})`);
    console.log(`  Gasto mensual  ${formatCents(s.monthlyCents)} (servicios activos)`);
    if (s.warnings.length) console.log(`\nAdvertencias:\n${s.warnings.map((w) => `  - ${w}`).join("\n")}`);
  } catch (e) {
    if (e instanceof LoadError) {
      console.error(`\nNo se importó nada. Corrija esto en ${reviewPath}:\n${e.problems.map((p) => `  - ${p}`).join("\n")}`);
      process.exitCode = 1;
    } else {
      if (!dryRun) console.error("\nLa importación se detuvo a medias. Restaure el respaldo indicado arriba antes de volver a intentarlo.");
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
