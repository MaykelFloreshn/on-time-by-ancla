import { z } from "zod";
import { api, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { createCorrectionRequest } from "@/lib/requests";
import { getRequestMeta } from "@/lib/request-meta";
import { zDate, zEventType, zText, zTime, zUuid } from "@/lib/validation";
import { localDateTimeToInstant } from "@/lib/time";

const Body = z.object({ attendanceDayId: zUuid, eventType: zEventType, targetEventId: zUuid.nullable().optional(), date: zDate, time: zTime, reason: zText(500, 5) });

export const POST = api(async (req) => {
  const u = await requirePermission("requests.create");
  const b = await parseBody(req, Body);
  const id = await createCorrectionRequest(
    u,
    { attendanceDayId: b.attendanceDayId, eventType: b.eventType, targetEventId: b.targetEventId ?? null, requestedAt: localDateTimeToInstant(b.date, b.time), reason: b.reason },
    await getRequestMeta(),
  );
  return { ok: true, id };
});
