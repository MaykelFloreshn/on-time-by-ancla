import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { employees, users } from "@/db/schema";
import { api, parseBody } from "@/lib/api";
import { requirePermission, revokeAllSessions } from "@/lib/auth";
import { assertCanManageAccount, loadEmployeeWithUser } from "@/lib/admin-employees";
import { audit } from "@/lib/audit";
import { getRequestMeta } from "@/lib/request-meta";
import { badRequest } from "@/lib/errors";
import { zUuid } from "@/lib/validation";

const Body = z.object({ action: z.enum(["activate", "deactivate", "lock", "unlock"]) });

export const POST = api(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const u = await requirePermission("employees.manage");
  const id = zUuid.parse((await ctx.params).id);
  const { action } = await parseBody(req, Body);
  const cur = await loadEmployeeWithUser(id);
  assertCanManageAccount(u, cur.roleKey);
  if (cur.user.id === u.userId) throw badRequest("No puedes cambiar el estado de tu propia cuenta");
  await db.transaction(async (tx) => {
    if (action === "deactivate") {
      await tx.update(users).set({ status: "DISABLED" }).where(eq(users.id, cur.user.id));
      await tx.update(employees).set({ active: false }).where(eq(employees.id, id));
    } else if (action === "activate") {
      await tx.update(users).set({ status: "ACTIVE", failedLoginCount: 0, lockedUntil: null }).where(eq(users.id, cur.user.id));
      await tx.update(employees).set({ active: true }).where(eq(employees.id, id));
    } else if (action === "lock") {
      await tx.update(users).set({ status: "LOCKED" }).where(eq(users.id, cur.user.id));
    } else {
      await tx.update(users).set({ status: "ACTIVE", failedLoginCount: 0, lockedUntil: null }).where(eq(users.id, cur.user.id));
    }
    await audit({ actorUserId: u.userId, action: `ACCOUNT_${action.toUpperCase()}`, entity: "user", entityId: cur.user.id, before: { status: cur.user.status, active: cur.emp.active }, meta: await getRequestMeta() }, tx);
  });
  if (action === "deactivate" || action === "lock") await revokeAllSessions(cur.user.id);
  return { ok: true };
});
