import { eq } from "drizzle-orm";
import { db } from "@/db";
import { companySettings } from "@/db/schema";
import { api } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { IMAGE_TYPES, storeUpload } from "@/lib/files";
import { logChange } from "@/lib/crud";

export const POST = api(async (req) => {
  const u = await requirePermission("settings.manage");
  const form = await req.formData();
  const id = await storeUpload(form.get("file") as File, { allowed: IMAGE_TYPES, maxBytes: 2 * 1024 * 1024, isPublic: true, uploadedById: u.userId });
  await db.update(companySettings).set({ logoFileId: id }).where(eq(companySettings.id, 1));
  await logChange(u, "LOGO_UPDATE", "company_settings", "1", null, { logoFileId: id });
  return { ok: true, fileId: id };
});

export const DELETE = api(async () => {
  const u = await requirePermission("settings.manage");
  await db.update(companySettings).set({ logoFileId: null }).where(eq(companySettings.id, 1));
  await logChange(u, "LOGO_REMOVE", "company_settings", "1", null, null);
  return { ok: true };
});
