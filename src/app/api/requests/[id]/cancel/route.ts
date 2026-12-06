import { api } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { cancelRequest } from "@/lib/requests";
import { getRequestMeta } from "@/lib/request-meta";
import { zUuid } from "@/lib/validation";

export const POST = api(async (_req, ctx: { params: Promise<{ id: string }> }) => {
  const u = await requireUser();
  const id = zUuid.parse((await ctx.params).id);
  await cancelRequest(u, id, await getRequestMeta());
  return { ok: true };
});
