import { db } from "@/db";
import { storedFiles } from "@/db/schema";
import { badRequest } from "./errors";

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];
export const DOC_TYPES = [...IMAGE_TYPES, "application/pdf"];

/** Valida tipo real por firma (magic bytes), no solo por la extensión. */
function sniff(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "image/png";
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.subarray(0, 4).toString() === "RIFF" && buf.subarray(8, 12).toString() === "WEBP") return "image/webp";
  if (buf.subarray(0, 5).toString() === "%PDF-") return "application/pdf";
  return null;
}

export async function storeUpload(file: File, opts: { allowed: string[]; maxBytes: number; isPublic?: boolean; uploadedById: string; ownerEmployeeId?: string | null }) {
  if (!file || typeof file.arrayBuffer !== "function") throw badRequest("Archivo no recibido");
  if (file.size > opts.maxBytes) throw badRequest(`El archivo supera el tamaño máximo (${Math.round(opts.maxBytes / 1024 / 1024)} MB)`);
  const buf = Buffer.from(await file.arrayBuffer());
  const mime = sniff(buf);
  if (!mime || !opts.allowed.includes(mime)) throw badRequest("Tipo de archivo no permitido");
  const [row] = await db
    .insert(storedFiles)
    .values({
      filename: (file.name || "archivo").replace(/[^\w.\- ]+/g, "_").slice(0, 120),
      mimeType: mime,
      sizeBytes: buf.length,
      data: buf,
      isPublic: opts.isPublic ?? false,
      uploadedById: opts.uploadedById,
      ownerEmployeeId: opts.ownerEmployeeId ?? null,
    })
    .returning({ id: storedFiles.id });
  return row.id;
}
