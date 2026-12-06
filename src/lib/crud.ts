/** Helpers para rutas CRUD administrativas simples con auditoría. */
import type { SessionUser } from "./auth";
import { audit } from "./audit";
import { getRequestMeta } from "./request-meta";

export async function logChange(u: SessionUser, action: string, entity: string, entityId: string | null, before: unknown, after: unknown) {
  await audit({ actorUserId: u.userId, action, entity, entityId, before, after, meta: await getRequestMeta() });
}
