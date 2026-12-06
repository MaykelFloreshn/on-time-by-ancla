import { api } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { DOC_TYPES, storeUpload } from "@/lib/files";

/** Adjuntos de solicitudes (PDF o imagen, máx. 5 MB). */
export const POST = api(async (req) => {
  const u = await requireUser();
  const form = await req.formData();
  const id = await storeUpload(form.get("file") as File, { allowed: DOC_TYPES, maxBytes: 5 * 1024 * 1024, uploadedById: u.userId, ownerEmployeeId: u.employee?.id ?? null });
  return { ok: true, fileId: id };
});
