import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { attendanceDays } from "@/db/schema";
import { api, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { deleteAttendanceDay } from "@/lib/attendance/engine";
import { getRequestMeta } from "@/lib/request-meta";
import { notFound } from "@/lib/errors";
import { zText, zUuid } from "@/lib/validation";

const Body = z.object({ dayId: zUuid, reason: zText(500, 10) });

/** Eliminación definitiva de una jornada. Solo Superadministrador; queda respaldo íntegro en Auditoría. */
export const POST = api(async (req) => {
  const u = await requirePermission("attendance.delete");
  const b = await parseBody(req, Body);
  const [day] = await db.select({ id: attendanceDays.id }).from(attendanceDays).where(eq(attendanceDays.id, b.dayId));
  if (!day) throw notFound("Jornada no encontrada");
  const r = await deleteAttendanceDay({ dayId: b.dayId, actorUserId: u.userId, reason: b.reason, meta: await getRequestMeta() });
  return { ok: true, ...r };
});
