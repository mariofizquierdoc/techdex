import { DomainError } from "./inventory";

/** Reads the `file` field of a form, refusing oversized files before buffering them. */
export async function uploadedFile(formData: FormData, maxBytes: number) {
  const file = formData.get("file");
  // Check for Blob, not File: the multipart decoder of server actions may hand over a Blob from another realm.
  if (!file || typeof file === "string" || typeof (file as Blob).arrayBuffer !== "function" || (file as Blob).size === 0) {
    throw new DomainError("Elija un archivo");
  }
  const blob = file as Blob & { name?: string };
  if (blob.size > maxBytes) throw new DomainError(`El archivo supera ${Math.round(maxBytes / 1024 / 1024)} MB`);
  return { bytes: new Uint8Array(await blob.arrayBuffer()), name: typeof blob.name === "string" ? blob.name : "" };
}
