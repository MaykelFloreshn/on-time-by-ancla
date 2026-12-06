import { z } from "zod";
import { api, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { authorizeLunchExcess } from "@/lib/requests";
import { getRequestMeta } from "@/lib/request-meta";
import { zText, zUuid } from "@/lib/validation";

const Body = z.object({ note: zText(500, 3) });

export const POST = api(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const u = await requirePermission("lunch.authorize");
  const id = zUuid.parse((await ctx.params).id);
  const { note } = await parseBody(req, Body);
  await authorizeLunchExcess(u, id, note, await getRequestMeta());
  return { ok: true };
});
