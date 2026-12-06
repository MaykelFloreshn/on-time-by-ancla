import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { sessions } from "@/db/schema";
import { api, parseBody } from "@/lib/api";
import { requireUser, revokeAllSessions } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { getRequestMeta } from "@/lib/request-meta";

const Body = z.object({ sessionId: z.string().uuid().optional(), allOthers: z.boolean().optional() });

/** Cierra una sesión propia o todas las demás. */
export const POST = api(async (req) => {
  const u = await requireUser();
  const b = await parseBody(req, Body);
  if (b.allOthers) await revokeAllSessions(u.userId, u.sessionId);
  else if (b.sessionId) await db.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.id, b.sessionId), eq(sessions.userId, u.userId)));
  await audit({ actorUserId: u.userId, action: "SESSION_REVOKE", entity: "session", entityId: b.sessionId ?? "all-others", meta: await getRequestMeta() });
  return { ok: true };
});
