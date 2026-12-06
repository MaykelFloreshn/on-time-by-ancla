import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { geofences } from "@/db/schema";
import { api, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { logChange } from "@/lib/crud";
import { zUuid } from "@/lib/validation";

const Fields = z.object({
  name: z.string().trim().min(2).max(120),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  radiusMeters: z.number().int().min(20).max(5000),
  active: z.boolean().optional(),
});

export const POST = api(async (req) => {
  const u = await requirePermission("settings.manage");
  const b = await parseBody(req, Fields);
  const [row] = await db.insert(geofences).values(b).returning();
  await logChange(u, "GEOFENCE_CREATE", "geofence", row.id, null, b);
  return { ok: true, id: row.id };
});

export const PATCH = api(async (req) => {
  const u = await requirePermission("settings.manage");
  const { id, ...b } = await parseBody(req, Fields.partial().extend({ id: zUuid }));
  const [before] = await db.select().from(geofences).where(eq(geofences.id, id));
  await db.update(geofences).set(b).where(eq(geofences.id, id));
  await logChange(u, "GEOFENCE_UPDATE", "geofence", id, before, b);
  return { ok: true };
});
