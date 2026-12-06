import { api } from "@/lib/api";
import { destroyCurrentSession, getCurrentUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { getRequestMeta } from "@/lib/request-meta";

export const POST = api(async () => {
  const u = await getCurrentUser();
  await destroyCurrentSession();
  if (u) await audit({ actorUserId: u.userId, action: "LOGOUT", entity: "user", entityId: u.userId, meta: await getRequestMeta() });
  return { ok: true };
});
