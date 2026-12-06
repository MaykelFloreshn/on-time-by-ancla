import { eq } from "drizzle-orm";
import { db } from "@/db";
import { employees } from "@/db/schema";
import { api } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { forbidden } from "@/lib/errors";
import { IMAGE_TYPES, storeUpload } from "@/lib/files";
import { audit } from "@/lib/audit";
import { getRequestMeta } from "@/lib/request-meta";

export const POST = api(async (req) => {
  const u = await requireUser();
  if (!u.employee) throw forbidden();
  const form = await req.formData();
  const id = await storeUpload(form.get("file") as File, { allowed: IMAGE_TYPES, maxBytes: 3 * 1024 * 1024, uploadedById: u.userId, ownerEmployeeId: u.employee.id });
  await db.update(employees).set({ photoFileId: id }).where(eq(employees.id, u.employee.id));
  await audit({ actorUserId: u.userId, action: "PHOTO_UPDATE", entity: "employee", entityId: u.employee.id, meta: await getRequestMeta() });
  return { ok: true, fileId: id };
});
