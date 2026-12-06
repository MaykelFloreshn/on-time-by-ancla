import { z } from "zod";
import { api, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { createManualDay } from "@/lib/attendance/engine";
import { getRequestMeta } from "@/lib/request-meta";
import { assertEmployeeAccess } from "@/lib/scope";
import { forbidden } from "@/lib/errors";
import { localDateTimeToInstant } from "@/lib/time";
import { zDate, zText, zTime, zUuid, zWorkMode } from "@/lib/validation";

const Body = z.object({ employeeId: zUuid, workDate: zDate, workMode: zWorkMode, clockInTime: zTime, reason: zText(500, 5) });

/** Registra una jornada omitida (p. ej. olvidó marcar la entrada). Luego se agregan los demás movimientos con correcciones. */
export const POST = api(async (req) => {
  const u = await requirePermission("attendance.correct");
  const b = await parseBody(req, Body);
  if (b.employeeId === u.employee?.id) throw forbidden("No puedes registrar jornadas propias");
  await assertEmployeeAccess(u, b.employeeId);
  const id = await createManualDay({
    employeeId: b.employeeId,
    workDate: b.workDate,
    workMode: b.workMode,
    clockIn: localDateTimeToInstant(b.workDate, b.clockInTime),
    actorUserId: u.userId,
    reason: b.reason,
    now: new Date(),
    meta: await getRequestMeta(),
  });
  return { ok: true, dayId: id };
});
