/** Alcance de datos: qué colaboradores puede ver un usuario. Se aplica en TODAS las consultas administrativas. */
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { SessionUser } from "./auth";
import { forbidden } from "./errors";

export type Scope = { all: true } | { all: false; employeeIds: string[] };

export async function getScope(u: SessionUser): Promise<Scope> {
  if (u.permissions.has("attendance.view_all")) return { all: true };
  if (!u.employee) return { all: false, employeeIds: [] };
  if (u.permissions.has("dashboard.view") || u.permissions.has("employees.view")) {
    // Supervisor: su equipo directo e indirecto (CTE recursivo).
    const rows = await db.execute<{ id: string }>(sql`
      WITH RECURSIVE team AS (
        SELECT id FROM employees WHERE supervisor_id = ${u.employee.id}
        UNION
        SELECT e.id FROM employees e JOIN team t ON e.supervisor_id = t.id
      )
      SELECT id FROM team`);
    return { all: false, employeeIds: rows.rows.map((r) => r.id) };
  }
  return { all: false, employeeIds: [u.employee.id] };
}

export function inScope(scope: Scope, employeeId: string) {
  return scope.all || scope.employeeIds.includes(employeeId);
}

/** Lanza 403 si el usuario no puede ver al colaborador (salvo a sí mismo). */
export async function assertEmployeeAccess(u: SessionUser, employeeId: string) {
  if (u.employee?.id === employeeId) return;
  const scope = await getScope(u);
  if (!inScope(scope, employeeId)) throw forbidden("No tienes acceso a la información de este colaborador");
}
