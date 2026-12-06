import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { api } from "@/lib/api";
import { generateTempPassword, hashPassword, requirePermission, revokeAllSessions } from "@/lib/auth";
import { assertCanManageAccount, loadEmployeeWithUser } from "@/lib/admin-employees";
import { audit } from "@/lib/audit";
import { getRequestMeta } from "@/lib/request-meta";
import { badRequest } from "@/lib/errors";
import { zUuid } from "@/lib/validation";

/** Restablecimiento administrativo: genera contraseña temporal (se muestra una vez) y exige cambiarla. */
export const POST = api(async (_req, ctx: { params: Promise<{ id: string }> }) => {
  const u = await requirePermission("users.reset_password");
  const id = zUuid.parse((await ctx.params).id);
  const cur = await loadEmployeeWithUser(id);
  assertCanManageAccount(u, cur.roleKey);
  if (cur.user.id === u.userId) throw badRequest("Usa 'Cambiar contraseña' en tu perfil");
  const temp = generateTempPassword();
  await db.update(users).set({ passwordHash: await hashPassword(temp), mustChangePassword: true, failedLoginCount: 0, lockedUntil: null, passwordChangedAt: new Date() }).where(eq(users.id, cur.user.id));
  await revokeAllSessions(cur.user.id);
  await audit({ actorUserId: u.userId, action: "PASSWORD_ADMIN_RESET", entity: "user", entityId: cur.user.id, meta: await getRequestMeta() });
  return { ok: true, username: cur.user.username, temporaryPassword: temp };
});
