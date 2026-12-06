import { db } from "@/db";
import { employees, users } from "@/db/schema";
import { api, parseBody } from "@/lib/api";
import { generateTempPassword, hashPassword, requirePermission } from "@/lib/auth";
import { EmployeeFields, assertRoleAssignable, setWorkGroups } from "@/lib/admin-employees";
import { audit } from "@/lib/audit";
import { getRequestMeta } from "@/lib/request-meta";
import { badRequest } from "@/lib/errors";

export const POST = api(async (req) => {
  const u = await requirePermission("employees.manage");
  const b = await parseBody(req, EmployeeFields);
  if (!b.allowedModes.includes(b.workMode)) b.allowedModes.push(b.workMode);
  const role = await assertRoleAssignable(u, b.roleKey);
  const temp = generateTempPassword();
  const hash = await hashPassword(temp);
  const meta = await getRequestMeta();
  const empId = await db.transaction(async (tx) => {
    const [user] = await tx.insert(users).values({ username: b.username, email: b.email, passwordHash: hash, roleId: role.id, mustChangePassword: true }).returning();
    const [emp] = await tx
      .insert(employees)
      .values({
        userId: user.id,
        employeeCode: b.employeeCode,
        fullName: b.fullName,
        phone: b.phone || null,
        departmentId: b.departmentId || null,
        positionId: b.positionId || null,
        supervisorId: b.supervisorId || null,
        hireDate: b.hireDate,
        workdayType: b.workdayType,
        workMode: b.workMode,
        allowedModes: b.allowedModes,
        lunchMinutesOverride: b.lunchMinutesOverride ?? null,
      })
      .returning();
    await audit({ actorUserId: u.userId, action: "EMPLOYEE_CREATE", entity: "employee", entityId: emp.id, after: { ...b }, meta }, tx);
    return emp.id;
  }).catch((e) => {
    const c = e?.code ?? e?.cause?.code;
    const constraint = e?.constraint ?? e?.cause?.constraint ?? "";
    if (c === "23505") {
      if (String(constraint).includes("username")) throw badRequest("Ese nombre de usuario ya existe");
      if (String(constraint).includes("email")) throw badRequest("Ese correo ya está registrado");
      if (String(constraint).includes("employee_code")) throw badRequest("Ese código de colaborador ya existe");
    }
    throw e;
  });
  await setWorkGroups(empId, b.workGroupIds);
  // La contraseña temporal se muestra UNA sola vez a quien crea la cuenta. Se exige cambiarla al ingresar.
  return { ok: true, id: empId, username: b.username, temporaryPassword: temp };
});
