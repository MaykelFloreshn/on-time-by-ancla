import { z } from "zod";
import { api, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { decideRequest } from "@/lib/requests";
import { getRequestMeta } from "@/lib/request-meta";
import { dispatchPendingEmails } from "@/lib/notifications";
import { zText, zUuid } from "@/lib/validation";

const Body = z.object({ decision: z.enum(["APPROVED", "REJECTED"]), comment: zText(500).nullable().optional() });

export const POST = api(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const u = await requirePermission("requests.approve");
  const id = zUuid.parse((await ctx.params).id);
  const b = await parseBody(req, Body);
  await decideRequest(u, id, b.decision, b.comment ?? null, await getRequestMeta());
  dispatchPendingEmails().catch(() => {});
  return { ok: true };
});
