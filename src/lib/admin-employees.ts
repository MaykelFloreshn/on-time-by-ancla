import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { employees, roles, users, workGroupMembers } from "@/db/schema";
import type { SessionUser } from "./auth";
import { badRequest, forbidden, notFound } from "./errors";
import { PRIVILEGED_ROLES, type RoleKey } from "./permissions";
import { zDate, zUuid, zWorkMode } from "./validation";

export const EmployeeFields = z.object({
  fullName: z.string().trim().min(3, "Nombre completo requerido").max(160),
  email: z.string().trim().toLowerCase().email("Correo inválido").max(160),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, "Usuario de al menos 3 caracteres")
    .max(60)
    .regex(/^[a-z0-9._-]+$/, "El usuario solo admite letras, números, punto, guion y guion bajo"),
  employeeCode: z.string().trim().min(1).max(30),
  phone: z.string().trim().max(40).nullable().optional(),
  departmentId: zUuid.nullable().optional(),
  positionId: zUuid.nullable().optional(),
  supervisorId: zUuid.nullable().optional(),
  hireDate: zDate,
  workdayType: z.enum(["TIEMPO_COMPLETO", "MEDIO_TIEMPO", "POR_TURNOS", "ESPECIAL"]),
  workMode: zWorkMode,
  allowedModes: z.array(zWorkMode).min(1).max(3),
  lunchMinutesOverride: z.number().int().min(0).max(240).nullable().optional(),
  roleKey: z.enum(["SUPERADMIN", "GERENCIA", "RRHH", "SUPERVISOR", "COLABORADOR"]),
  workGroupIds: z.array(zUuid).max(20).optional(),
});

export async function assertRoleAssignable(actor: SessionUser, roleKey: RoleKey, currentRoleKey?: RoleKey) {
  const privileged = PRIVILEGED_ROLES.includes(roleKey) || (currentRoleKey && PRIVILEGED_ROLES.includes(currentRoleKey));
  if (privileged && !actor.permissions.has("users.assign_privileged_roles")) {
    throw forbidden("Solo un Superadministrador puede asignar o modificar roles de Gerencia, RR. HH. o Superadministrador");
  }
  const [r] = await db.select().from(roles).where(eq(roles.key, roleKey));
  if (!r) throw badRequest("Rol inválido");
  return r;
}

/** Evita ciclos de supervisión (A supervisa a B y B a A). */
export async function assertNoSupervisorCycle(employeeId: string, supervisorId: string | null | undefined) {
  if (!supervisorId) return;
  if (supervisorId === employeeId) throw badRequest("Un colaborador no puede ser su propio supervisor");
  const rows = await db.execute<{ id: string }>(sql`
    WITH RECURSIVE team AS (
      SELECT id FROM employees WHERE supervisor_id = ${employeeId}
      UNION SELECT e.id FROM employees e JOIN team t ON e.supervisor_id = t.id
    ) SELECT id FROM team WHERE id = ${supervisorId}`);
  if (rows.rows.length) throw badRequest("El supervisor elegido forma parte del equipo de este colaborador (ciclo de supervisión)");
}

export async function setWorkGroups(employeeId: string, ids: string[] | undefined) {
  if (!ids) return;
  await db.delete(workGroupMembers).where(eq(workGroupMembers.employeeId, employeeId));
  if (ids.length) await db.insert(workGroupMembers).values(ids.map((workGroupId) => ({ workGroupId, employeeId }))).onConflictDoNothing();
}

export async function loadEmployeeWithUser(id: string) {
  const [row] = await db
    .select({ emp: employees, user: users, roleKey: roles.key })
    .from(employees)
    .innerJoin(users, eq(users.id, employees.userId))
    .innerJoin(roles, eq(roles.id, users.roleId))
    .where(eq(employees.id, id));
  if (!row) throw notFound("Colaborador no encontrado");
  return { ...row, roleKey: row.roleKey as RoleKey };
}

/** HR no puede administrar cuentas privilegiadas (salvo Superadmin). */
export function assertCanManageAccount(actor: SessionUser, targetRole: RoleKey) {
  if (PRIVILEGED_ROLES.includes(targetRole) && !actor.permissions.has("users.assign_privileged_roles")) {
    throw forbidden("Solo un Superadministrador puede administrar cuentas de Gerencia, RR. HH. o Superadministrador");
  }
}
export { and };
