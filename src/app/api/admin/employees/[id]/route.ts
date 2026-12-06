import { eq } from "drizzle-orm";
import { db } from "@/db";
import { employees, users } from "@/db/schema";
import { api, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { EmployeeFields, assertCanManageAccount, assertNoSupervisorCycle, assertRoleAssignable, loadEmployeeWithUser, setWorkGroups } from "@/lib/admin-employees";
import { audit } from "@/lib/audit";
import { getRequestMeta } from "@/lib/request-meta";
import { badRequest } from "@/lib/errors";
import { zUuid } from "@/lib/validation";

export const PATCH = api(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const u = await requirePermission("employees.manage");
  const id = zUuid.parse((await ctx.params).id);
  const b = await parseBody(req, EmployeeFields.partial());
  const cur = await loadEmployeeWithUser(id);
  // Editar cuentas privilegiadas (Gerencia, RR. HH., Superadmin) requiere Superadministrador.
  assertCanManageAccount(u, cur.roleKey);
  const role = b.roleKey && b.roleKey !== cur.roleKey ? await assertRoleAssignable(u, b.roleKey, cur.roleKey) : null;
  if (role && cur.user.id === u.userId) throw badRequest("No puedes cambiar tu propio rol");
  await assertNoSupervisorCycle(id, b.supervisorId);
  const mode = b.workMode ?? cur.emp.workMode;
  const allowed = b.allowedModes ? Array.from(new Set([...b.allowedModes, mode])) : undefined;
  await db.transaction(async (tx) => {
    if (b.username || b.email || role) {
      await tx.update(users).set({ ...(b.username && { username: b.username }), ...(b.email && { email: b.email }), ...(role && { roleId: role.id }) }).where(eq(users.id, cur.user.id));
    }
    await tx
      .update(employees)
      .set({
        ...(b.fullName !== undefined && { fullName: b.fullName }),
        ...(b.employeeCode !== undefined && { employeeCode: b.employeeCode }),
        ...(b.phone !== undefined && { phone: b.phone || null }),
        ...(b.departmentId !== undefined && { departmentId: b.departmentId || null }),
        ...(b.positionId !== undefined && { positionId: b.positionId || null }),
        ...(b.supervisorId !== undefined && { supervisorId: b.supervisorId || null }),
        ...(b.hireDate !== undefined && { hireDate: b.hireDate }),
        ...(b.workdayType !== undefined && { workdayType: b.workdayType }),
        ...(b.workMode !== undefined && { workMode: b.workMode }),
        ...(allowed && { allowedModes: allowed }),
        ...(b.lunchMinutesOverride !== undefined && { lunchMinutesOverride: b.lunchMinutesOverride }),
      })
      .where(eq(employees.id, id));
    await audit(
      { actorUserId: u.userId, action: "EMPLOYEE_UPDATE", entity: "employee", entityId: id, before: { ...cur.emp, username: cur.user.username, email: cur.user.email, role: cur.roleKey }, after: b, meta: await getRequestMeta() },
      tx,
    );
  });
  await setWorkGroups(id, b.workGroupIds);
  return { ok: true };
});
