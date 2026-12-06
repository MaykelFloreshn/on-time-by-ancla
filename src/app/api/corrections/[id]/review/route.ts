import { z } from "zod";
import { api, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { reviewCorrection } from "@/lib/requests";
import { getRequestMeta } from "@/lib/request-meta";
import { zText, zUuid } from "@/lib/validation";

const Body = z.object({ decision: z.enum(["APPROVED", "REJECTED"]), note: zText(500).nullable().optional() });

export const POST = api(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const u = await requirePermission("attendance.correct");
  const id = zUuid.parse((await ctx.params).id);
  const b = await parseBody(req, Body);
  await reviewCorrection(u, id, b.decision, b.note ?? null, await getRequestMeta());
  return { ok: true };
});
