import { randomUUID } from "node:crypto";
import { mkdir, readFile as fsReadFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Uploaded files (signed actas, the letterhead) live under STORAGE_DIR; the database stores paths relative to it.
 * File names are always generated here, never taken from the upload, so a path can't escape the folder.
 */
export function storageRoot(): string {
  return path.resolve(process.env.STORAGE_DIR || "./storage");
}

/** Resolves a stored relative path, refusing anything that would land outside the storage folder. */
function resolveInside(relPath: string): string {
  const root = storageRoot();
  const full = path.resolve(root, relPath);
  if (full !== root && full.startsWith(root + path.sep)) return full;
  throw new Error(`Ruta fuera del almacenamiento: ${relPath}`);
}

export type FileKind = { ext: "pdf" | "jpg" | "png"; mime: "application/pdf" | "image/jpeg" | "image/png" };

/** Identifies a file by its first bytes, not by the name or type the browser claims. */
export function sniffType(bytes: Uint8Array): FileKind | null {
  const starts = (...sig: number[]) => sig.every((b, i) => bytes[i] === b);
  if (starts(0x25, 0x50, 0x44, 0x46, 0x2d)) return { ext: "pdf", mime: "application/pdf" }; // %PDF-
  if (starts(0xff, 0xd8, 0xff)) return { ext: "jpg", mime: "image/jpeg" };
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { ext: "png", mime: "image/png" };
  return null;
}

/** Writes bytes to `<subdir>/<random>.<ext>` (via a temp file, so a crash never leaves half a file). */
export async function saveFile(subdir: string, ext: string, bytes: Uint8Array): Promise<string> {
  const rel = path.posix.join(subdir, `${randomUUID()}.${ext}`);
  const full = resolveInside(rel);
  await mkdir(path.dirname(full), { recursive: true });
  const tmp = `${full}.tmp`;
  await writeFile(tmp, bytes);
  await rename(tmp, full);
  return rel;
}

export async function readStoredFile(relPath: string): Promise<Buffer> {
  return fsReadFile(resolveInside(relPath));
}

/** Like readStoredFile, but null when the file is missing. */
export async function tryReadStoredFile(relPath: string | null | undefined): Promise<Buffer | null> {
  if (!relPath) return null;
  try {
    return await readStoredFile(relPath);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

/** Deletes a stored file; a file already gone is not an error. */
export async function deleteStoredFile(relPath: string | null | undefined): Promise<void> {
  if (!relPath) return;
  await rm(resolveInside(relPath), { force: true });
}
