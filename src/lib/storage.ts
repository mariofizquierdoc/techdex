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

/** Pixel size of a PNG or JPEG, read from its header; null for anything else or a damaged file. */
export function imageSize(bytes: Uint8Array): { width: number; height: number } | null {
  const kind = sniffType(bytes);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (kind?.ext === "png" && bytes.length >= 24) return { width: view.getUint32(16), height: view.getUint32(20) };
  if (kind?.ext === "jpg") {
    // Walk the JPEG segments to the frame header (SOF0–SOF15, except DHT/JPG/DAC markers C4, C8, CC).
    let i = 2;
    while (i + 9 < bytes.length && bytes[i] === 0xff) {
      const marker = bytes[i + 1];
      const length = view.getUint16(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { width: view.getUint16(i + 7), height: view.getUint16(i + 5) };
      }
      i += 2 + length;
    }
  }
  return null;
}

/**
 * How a letterhead image is printed: an A4-shaped portrait image (height/width ≈ 1.41) covers the whole page behind
 * the text, like the Word format; anything else (a logo) goes in the page header at its own proportions.
 */
export function letterheadMode(size: { width: number; height: number } | null): "page" | "logo" {
  if (!size || size.width <= 0) return "logo";
  const ratio = size.height / size.width;
  return ratio > 1.3 && ratio < 1.55 ? "page" : "logo";
}
