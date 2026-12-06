import { and, eq, gte, inArray, lte, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { attendanceDays, departments, employees, incidents } from "@/db/schema";
import type { Scope } from "./scope";
import { addDaysStr, startOfWeekStr } from "./time";
import { INCIDENT_LABEL } from "./reports";

export type DashFilters = { from: string; to: string; departmentId?: string; employeeId?: string; mode?: "PRESENCIAL" | "REMOTO" | "EXTERNO" };

function conds(scope: Scope, f: DashFilters, from: string, to: string): SQL[] {
  const c: SQL[] = [gte(attendanceDays.workDate, from), lte(attendanceDays.workDate, to)];
  if (!scope.all) c.push(inArray(attendanceDays.employeeId, scope.employeeIds.length ? scope.employeeIds : ["00000000-0000-0000-0000-000000000000"]));
  if (f.departmentId) c.push(eq(employees.departmentId, f.departmentId));
  if (f.employeeId) c.push(eq(attendanceDays.employeeId, f.employeeId));
  if (f.mode) c.push(eq(attendanceDays.workMode, f.mode));
  return c;
}

export async function dashboardCharts(scope: Scope, f: DashFilters) {
  // Tendencia diaria (jornadas registradas y tardanzas)
  const trend = await db
    .select({ date: attendanceDays.workDate, days: sql<number>`count(*)::int`, late: sql<number>`count(*) filter (where ${attendanceDays.lateMinutes} > 0)::int`, worked: sql<number>`coalesce(sum(${attendanceDays.workedMinutes}),0)::int` })
    .from(attendanceDays)
    .innerJoin(employees, eq(employees.id, attendanceDays.employeeId))
    .where(and(...conds(scope, f, f.from, f.to)))
    .groupBy(attendanceDays.workDate)
    .orderBy(attendanceDays.workDate);

  // Puntualidad semanal (últimas 8 semanas hasta 'to')
  const wStart = addDaysStr(startOfWeekStr(f.to), -7 * 7);
  const weeklyRaw = await db
    .select({ date: attendanceDays.workDate, late: attendanceDays.lateMinutes })
    .from(attendanceDays)
    .innerJoin(employees, eq(employees.id, attendanceDays.employeeId))
    .where(and(...conds(scope, { ...f, from: wStart }, wStart, f.to)));
  const weeks = new Map<string, { total: number; onTime: number }>();
  for (let i = 0; i < 8; i++) weeks.set(addDaysStr(wStart, i * 7), { total: 0, onTime: 0 });
  for (const r of weeklyRaw) {
    const w = weeks.get(startOfWeekStr(r.date));
    if (!w) continue;
    w.total++;
    if (r.late === 0) w.onTime++;
  }
  const weekly = [...weeks.entries()].map(([week, v]) => ({ week, pct: v.total ? Math.round((v.onTime / v.total) * 100) : null, total: v.total }));

  // Modalidades
  const modes = await db
    .select({ mode: attendanceDays.workMode, n: sql<number>`count(*)::int` })
    .from(attendanceDays)
    .innerJoin(employees, eq(employees.id, attendanceDays.employeeId))
    .where(and(...conds(scope, f, f.from, f.to)))
    .groupBy(attendanceDays.workMode);

  // Horas por departamento
  const byDept = await db
    .select({ dept: sql<string>`coalesce(${departments.name}, 'Sin departamento')`, worked: sql<number>`coalesce(sum(${attendanceDays.workedMinutes}),0)::int`, days: sql<number>`count(*)::int` })
    .from(attendanceDays)
    .innerJoin(employees, eq(employees.id, attendanceDays.employeeId))
    .leftJoin(departments, eq(departments.id, employees.departmentId))
    .where(and(...conds(scope, f, f.from, f.to)))
    .groupBy(departments.name)
    .orderBy(sql`3 desc`);

  // Incidencias por tipo
  const ic: SQL[] = [gte(incidents.workDate, f.from), lte(incidents.workDate, f.to)];
  if (!scope.all) ic.push(inArray(incidents.employeeId, scope.employeeIds.length ? scope.employeeIds : ["00000000-0000-0000-0000-000000000000"]));
  if (f.departmentId) ic.push(eq(employees.departmentId, f.departmentId));
  if (f.employeeId) ic.push(eq(incidents.employeeId, f.employeeId));
  const incs = await db
    .select({ type: incidents.type, n: sql<number>`count(*)::int`, open: sql<number>`count(*) filter (where ${incidents.status} = 'OPEN')::int` })
    .from(incidents)
    .innerJoin(employees, eq(employees.id, incidents.employeeId))
    .where(and(...ic))
    .groupBy(incidents.type)
    .orderBy(sql`2 desc`);

  return {
    trend,
    weekly,
    modes: (["PRESENCIAL", "REMOTO", "EXTERNO"] as const).map((m) => ({ mode: m, n: modes.find((x) => x.mode === m)?.n ?? 0 })),
    byDept: byDept.map((d) => ({ dept: d.dept, hours: Math.round(d.worked / 6) / 10, days: d.days })),
    incidents: incs.map((i) => ({ type: INCIDENT_LABEL[i.type], n: i.n, open: i.open })),
  };
}
