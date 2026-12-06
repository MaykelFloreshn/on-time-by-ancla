import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { api, parseBody } from "@/lib/api";
import { hashPassword, passwordPolicyError, requireUser, revokeAllSessions, verifyPassword } from "@/lib/auth";
import { badRequest } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { getRequestMeta } from "@/lib/request-meta";
import { audit } from "@/lib/audit";

const Body = z.object({ currentPassword: z.string().max(200), newPassword: z.string().max(200) });

export const POST = api(async (req) => {
  const u = await requireUser({ allowPasswordChange: true });
  rateLimit(`chpw:${u.userId}`, 10, 15 * 60_000);
  const { currentPassword, newPassword } = await parseBody(req, Body);
  const [row] = await db.select().from(users).where(eq(users.id, u.userId));
  if (!(await verifyPassword(currentPassword, row.passwordHash))) throw badRequest("La contraseña actual no es correcta");
  const err = passwordPolicyError(newPassword);
  if (err) throw badRequest(err);
  if (currentPassword === newPassword) throw badRequest("La nueva contraseña debe ser diferente a la actual");
  await db.update(users).set({ passwordHash: await hashPassword(newPassword), mustChangePassword: false, passwordChangedAt: new Date() }).where(eq(users.id, u.userId));
  await revokeAllSessions(u.userId, u.sessionId); // cierra las demás sesiones
  await audit({ actorUserId: u.userId, action: "PASSWORD_CHANGE", entity: "user", entityId: u.userId, meta: await getRequestMeta() });
  return { ok: true };
});
