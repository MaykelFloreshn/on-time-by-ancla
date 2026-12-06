import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { attendanceDays } from "@/db/schema";
import { api, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { applyCorrection } from "@/lib/attendance/engine";
import { getRequestMeta } from "@/lib/request-meta";
import { assertEmployeeAccess } from "@/lib/scope";
import { forbidden, notFound } from "@/lib/errors";
import { localDateTimeToInstant } from "@/lib/time";
import { zBreakType, zDate, zEventType, zText, zTime, zUuid } from "@/lib/validation";

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("ADD"), dayId: zUuid, type: zEventType, date: zDate, time: zTime, reason: zText(500, 5), breakType: zBreakType.optional(), breakReason: zText(200).optional() }),
  z.object({ action: z.literal("REPLACE"), dayId: zUuid, targetEventId: zUuid, date: zDate, time: zTime, reason: zText(500, 5) }),
  z.object({ action: z.literal("VOID"), dayId: zUuid, targetEventId: zUuid, reason: zText(500, 5) }),
]);

export const POST = api(async (req) => {
  const u = await requirePermission("attendance.correct");
  const b = await parseBody(req, Body);
  const [day] = await db.select().from(attendanceDays).where(eq(attendanceDays.id, b.dayId));
  if (!day) throw notFound("Jornada no encontrada");
  if (day.employeeId === u.employee?.id) throw forbidden("No puedes corregir tus propias marcaciones");
  await assertEmployeeAccess(u, day.employeeId);
  const meta = await getRequestMeta();
  const now = new Date();
  const r =
    b.action === "VOID"
      ? await applyCorrection({ action: "VOID", targetEventId: b.targetEventId, dayId: b.dayId, actorUserId: u.userId, reason: b.reason, now, meta })
      : b.action === "REPLACE"
        ? await applyCorrection({ action: "REPLACE", targetEventId: b.targetEventId, at: localDateTimeToInstant(b.date, b.time), dayId: b.dayId, actorUserId: u.userId, reason: b.reason, now, meta })
        : await applyCorrection({
            action: "ADD",
            type: b.type,
            at: localDateTimeToInstant(b.date, b.time),
            dayId: b.dayId,
            actorUserId: u.userId,
            reason: b.reason,
            now,
            meta,
            breakInfo: b.type === "BREAK_START" ? { breakType: b.breakType ?? "OTRO", reason: b.breakReason || b.reason } : undefined,
          });
  return { ok: true, ...r };
});
