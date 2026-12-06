import { z } from "zod";
import { api, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { createLeaveRequest } from "@/lib/requests";
import { getRequestMeta } from "@/lib/request-meta";
import { dispatchPendingEmails } from "@/lib/notifications";
import { zDate, zText, zTime, zUuid } from "@/lib/validation";

const Body = z.object({
  leaveTypeId: zUuid,
  startDate: zDate,
  endDate: zDate,
  startTime: zTime.nullable().optional(),
  endTime: zTime.nullable().optional(),
  reason: zText(200, 3),
  description: zText(1000).nullable().optional(),
  attachmentFileId: zUuid.nullable().optional(),
});

export const POST = api(async (req) => {
  const u = await requirePermission("requests.create");
  const b = await parseBody(req, Body);
  const id = await createLeaveRequest(u, b, await getRequestMeta());
  dispatchPendingEmails().catch(() => {});
  return { ok: true, id };
});
