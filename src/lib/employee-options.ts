import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { departments, employees, positions, roles, workGroups } from "@/db/schema";
import type { SessionUser } from "./auth";
import { PRIVILEGED_ROLES } from "./permissions";

export async function employeeFormOptions(u: SessionUser) {
  const [deps, pos, sups, groups, rs] = await Promise.all([
    db.select({ id: departments.id, name: departments.name }).from(departments).where(eq(departments.active, true)).orderBy(asc(departments.name)),
    db.select({ id: positions.id, name: positions.name, departmentId: positions.departmentId }).from(positions).where(eq(positions.active, true)).orderBy(asc(positions.name)),
    db.select({ id: employees.id, name: employees.fullName }).from(employees).where(eq(employees.active, true)).orderBy(asc(employees.fullName)),
    db.select({ id: workGroups.id, name: workGroups.name }).from(workGroups).orderBy(asc(workGroups.name)),
    db.select({ key: roles.key, name: roles.name }).from(roles).orderBy(asc(roles.rank)),
  ]);
  const canPriv = u.permissions.has("users.assign_privileged_roles");
  return { departments: deps, positions: pos, supervisors: sups, workGroups: groups, roles: rs.filter((r) => canPriv || !PRIVILEGED_ROLES.includes(r.key as never)) };
}
export type EmployeeFormOptions = Awaited<ReturnType<typeof employeeFormOptions>>;
