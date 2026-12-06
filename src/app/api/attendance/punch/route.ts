import { z } from "zod";
import { api, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { forbidden } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { getRequestMeta } from "@/lib/request-meta";
import { punch } from "@/lib/attendance/engine";
import { dispatchPendingEmails } from "@/lib/notifications";
import { zBreakType, zEventType, zText, zWorkMode } from "@/lib/validation";

// Nota: el cuerpo NO acepta hora. La hora siempre es la del servidor.
const Body = z
  .object({
    type: zEventType,
    workMode: zWorkMode.optional(),
    clientRequestId: z.string().min(8).max(80).optional(),
    notes: zText(300).optional(),
    location: z
      .object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180), accuracy: z.number().min(0).max(100000).nullable().optional() })
      .nullable()
      .optional(),
    breakInfo: z.object({ breakType: zBreakType, reason: zText(200, 2) }).nullable().optional(),
    external: z
      .object({ activityType: zText(60, 2), client: zText(160).nullable().optional(), project: zText(160).nullable().optional(), location: zText(200).nullable().optional(), description: zText(500, 3) })
      .nullable()
      .optional(),
  })
  .strict();

export const POST = api(async (req) => {
  const u = await requirePermission("attendance.punch");
  if (!u.employee) throw forbidden("Tu usuario no tiene perfil de colaborador");
  rateLimit(`punch:${u.userId}`, 20, 60_000);
  const body = await parseBody(req, Body);
  const result = await punch({
    employeeId: u.employee.id,
    actorUserId: u.userId,
    type: body.type,
    now: new Date(), // hora del servidor
    workMode: body.workMode,
    location: body.location ?? null,
    notes: body.notes,
    breakInfo: body.breakInfo ?? null,
    external: body.external ?? null,
    clientRequestId: body.clientRequestId,
    meta: await getRequestMeta(),
  });
  dispatchPendingEmails().catch((e) => console.error("[email]", e));
  return result;
});
