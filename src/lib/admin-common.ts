import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { departments, employees } from "@/db/schema";
import type { Scope } from "./scope";
import { isValidDateStr, localDateOf, addDaysStr } from "./time";

export async function filterOptions(scope: Scope) {
  const deps = await db.select({ id: departments.id, name: departments.name }).from(departments).where(eq(departments.active, true)).orderBy(asc(departments.name));
  const emps = await db
    .select({ id: employees.id, name: employees.fullName })
    .from(employees)
    .where(and(eq(employees.active, true), scope.all ? undefined : inArray(employees.id, scope.employeeIds.length ? scope.employeeIds : ["00000000-0000-0000-0000-000000000000"])))
    .orderBy(asc(employees.fullName));
  return { departments: deps, employees: emps };
}

export function parseFilters(sp: Record<string, string | undefined>, defaultDays = 30) {
  const today = localDateOf(new Date());
  const to = sp.hasta && isValidDateStr(sp.hasta) ? sp.hasta : today;
  const from = sp.desde && isValidDateStr(sp.desde) ? sp.desde : addDaysStr(to, -(defaultDays - 1));
  const uuid = (v?: string) => (v && /^[0-9a-f-]{36}$/i.test(v) ? v : undefined);
  const mode = ["PRESENCIAL", "REMOTO", "EXTERNO"].includes(sp.modalidad ?? "") ? (sp.modalidad as "PRESENCIAL" | "REMOTO" | "EXTERNO") : undefined;
  const date = sp.fecha && isValidDateStr(sp.fecha) ? sp.fecha : today;
  return { from: from <= to ? from : to, to, departmentId: uuid(sp.depto), employeeId: uuid(sp.colaborador), mode, date, today };
}
