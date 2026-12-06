import { z } from "zod";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { passwordResetTokens, users } from "@/db/schema";
import { api, parseBody } from "@/lib/api";
import { hashPassword, hashToken, passwordPolicyError, revokeAllSessions } from "@/lib/auth";
import { badRequest } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { getRequestMeta } from "@/lib/request-meta";
import { audit } from "@/lib/audit";

const Body = z.object({ token: z.string().min(10).max(200), password: z.string().max(200) });

export const POST = api(async (req) => {
  const meta = await getRequestMeta();
  rateLimit(`reset:${meta.ip}`, 10, 15 * 60_000);
  const { token, password } = await parseBody(req, Body);
  const err = passwordPolicyError(password);
  if (err) throw badRequest(err);
  const [t] = await db
    .select()
    .from(passwordResetTokens)
    .where(and(eq(passwordResetTokens.tokenHash, hashToken(token)), isNull(passwordResetTokens.usedAt), gt(passwordResetTokens.expiresAt, new Date())));
  if (!t) throw badRequest("El enlace no es válido o ya expiró. Solicita uno nuevo.");
  await db.transaction(async (tx) => {
    await tx.update(passwordResetTokens).set({ usedAt: new Date() }).where(eq(passwordResetTokens.id, t.id));
    await tx
      .update(users)
      .set({ passwordHash: await hashPassword(password), mustChangePassword: false, passwordChangedAt: new Date(), failedLoginCount: 0, lockedUntil: null })
      .where(eq(users.id, t.userId));
  });
  await revokeAllSessions(t.userId);
  await audit({ actorUserId: t.userId, action: "PASSWORD_RESET", entity: "user", entityId: t.userId, meta });
  return { ok: true };
});
