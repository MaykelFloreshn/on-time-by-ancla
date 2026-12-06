/** Reportes con datos reales de la base de datos, respetando el alcance del usuario. */
import { and, asc, desc, eq, gte, inArray, lte, or, type SQL } from "drizzle-orm";
import { db } from "@/db";
import {
  attendanceDays,
  departments,
  employees,
  incidents,
  leaveRequests,
  leaveTypes,
  lunchRecords,
  positions,
} from "@/db/schema";
import type { Scope } from "./scope";
import { fmtMinutes, fmtTime } from "./time";

export const REPORTS = {
  general: "Asistencia general",
  individual: "Asistencia individual",
  puntualidad: "Puntualidad",
  tardanzas: "Tardanzas",
  horas: "Horas trabajadas",
  almuerzos: "Almuerzos",
  ausencias: "Ausencias",
  horas_extras: "Horas extras",
  permisos: "Permisos y solicitudes",
  incidencias: "Incidencias",
} as const;
export type ReportKey = keyof typeof REPORTS;

export type Column = { key: string; label: string; numeric?: boolean };
export type ReportTable = { key: ReportKey; title: string; subtitle: string; columns: Column[]; rows: Record<string, string | number>[]; totals?: Record<string, string | number> };

export type ReportFilters = { from: string; to: string; departmentId?: string; employeeId?: string; mode?: "PRESENCIAL" | "REMOTO" | "EXTERNO" };

const MODE_LABEL = { PRESENCIAL: "Presencial", REMOTO: "Remoto", EXTERNO: "Externo" } as const;
const DAY_STATUS: Record<string, string> = { WORKING: "En curso", ON_LUNCH: "En almuerzo", ON_BREAK: "Salida temporal", CLOSED: "Completa", INCOMPLETE: "Incompleta" };
const INC_LABEL: Record<string, string> = {
  LATE: "Tardanza",
  EARLY_LEAVE: "Salida anticipada",
  LUNCH_EXCEEDED: "Almuerzo excedido",
  MISSING_LUNCH_RETURN: "Sin regreso de almuerzo",
  MISSING_BREAK_RETURN: "Sin regreso de salida",
  UNCLOSED_DAY: "Jornada sin cerrar",
  ABSENCE: "Ausencia",
  LOCATION_UNVERIFIED: "Ubicación no verificada",
  BREAK_UNAUTHORIZED: "Salida no autorizada",
  OTHER: "Otra",
};
export const INCIDENT_LABEL = INC_LABEL;
const INC_STATUS: Record<string, string> = { OPEN: "Abierta", JUSTIFIED: "Justificada", RESOLVED: "Resuelta", DISMISSED: "Descartada" };
export const INCIDENT_STATUS_LABEL = INC_STATUS;
const REQ_STATUS: Record<string, string> = { PENDING: "Pendiente", APPROVED: "Aprobada", REJECTED: "Rechazada", CANCELLED: "Cancelada" };
export const REQUEST_STATUS_LABEL = REQ_STATUS;
const LUNCH_STATUS: Record<string, string> = { ACTIVE: "En curso", WITHIN: "Dentro del tiempo", EXCEEDED: "Excedido", AUTHORIZED: "Exceso autorizado" };
export const LUNCH_STATUS_LABEL = LUNCH_STATUS;

function employeeConds(scope: Scope, f: ReportFilters): SQL[] {
  const c: SQL[] = [];
  if (!scope.all) c.push(inArray(employees.id, scope.employeeIds.length ? scope.employeeIds : ["00000000-0000-0000-0000-000000000000"]));
  if (f.departmentId) c.push(eq(employees.departmentId, f.departmentId));
  if (f.employeeId) c.push(eq(employees.id, f.employeeId));
  return c;
}

async function dayRows(scope: Scope, f: ReportFilters) {
  const c = [...employeeConds(scope, f), gte(attendanceDays.workDate, f.from), lte(attendanceDays.workDate, f.to)];
  if (f.mode) c.push(eq(attendanceDays.workMode, f.mode));
  return db
    .select({ d: attendanceDays, name: employees.fullName, code: employees.employeeCode, dept: departments.name, pos: positions.name })
    .from(attendanceDays)
    .innerJoin(employees, eq(employees.id, attendanceDays.employeeId))
    .leftJoin(departments, eq(departments.id, employees.departmentId))
    .leftJoin(positions, eq(positions.id, employees.positionId))
    .where(and(...c))
    .orderBy(asc(attendanceDays.workDate), asc(employees.fullName));
}

async function scopedEmployees(scope: Scope, f: ReportFilters) {
  return db
    .select({ id: employees.id, name: employees.fullName, code: employees.employeeCode, dept: departments.name })
    .from(employees)
    .leftJoin(departments, eq(departments.id, employees.departmentId))
    .where(and(...employeeConds(scope, f)))
    .orderBy(employees.fullName);
}

async function incidentRows(scope: Scope, f: ReportFilters, types?: string[]) {
  const c = [...employeeConds(scope, f), gte(incidents.workDate, f.from), lte(incidents.workDate, f.to)];
  if (types) c.push(inArray(incidents.type, types as (typeof incidents.type.enumValues)[number][]));
  return db
    .select({ i: incidents, name: employees.fullName, code: employees.employeeCode, dept: departments.name })
    .from(incidents)
    .innerJoin(employees, eq(employees.id, incidents.employeeId))
    .leftJoin(departments, eq(departments.id, employees.departmentId))
    .where(and(...c))
    .orderBy(asc(incidents.workDate), asc(employees.fullName));
}

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");

export async function buildReport(key: ReportKey, scope: Scope, f: ReportFilters): Promise<ReportTable> {
  const subtitle = `Del ${f.from} al ${f.to}`;
  const base = { key, title: REPORTS[key], subtitle };

  if (key === "general" || key === "horas" || key === "puntualidad") {
    const days = await dayRows(scope, f);
    const emps = await scopedEmployees(scope, f);
    const abs = await incidentRows(scope, f, ["ABSENCE"]);
    const inc = await incidentRows(scope, f);
    const agg = new Map<string, { days: number; late: number; lateMin: number; worked: number; expected: number; overtime: number; lunch: number; presence: number; incomplete: number; early: number }>();
    for (const e of emps) agg.set(e.id, { days: 0, late: 0, lateMin: 0, worked: 0, expected: 0, overtime: 0, lunch: 0, presence: 0, incomplete: 0, early: 0 });
    for (const { d } of days) {
      const a = agg.get(d.employeeId);
      if (!a) continue;
      a.days++;
      if (d.lateMinutes > 0) a.late++;
      a.lateMin += d.lateMinutes;
      a.worked += d.workedMinutes;
      a.expected += d.expectedMinutes;
      a.overtime += d.overtimeMinutes;
      a.lunch += d.lunchMinutes;
      a.presence += d.presenceMinutes;
      if (d.status === "INCOMPLETE") a.incomplete++;
      if (d.earlyLeaveMinutes > 0) a.early++;
    }
    const absBy = (id: string) => abs.filter((x) => x.i.employeeId === id && x.i.status !== "JUSTIFIED").length;
    const incBy = (id: string) => inc.filter((x) => x.i.employeeId === id).length;
    const rowsFor = emps.filter((e) => !f.mode || days.some((x) => x.d.employeeId === e.id));
    if (key === "general") {
      return {
        ...base,
        columns: [
          { key: "code", label: "Código" },
          { key: "name", label: "Colaborador" },
          { key: "dept", label: "Departamento" },
          { key: "days", label: "Días trabajados", numeric: true },
          { key: "late", label: "Tardanzas", numeric: true },
          { key: "absences", label: "Ausencias", numeric: true },
          { key: "incomplete", label: "Incompletas", numeric: true },
          { key: "worked", label: "Horas trabajadas" },
          { key: "overtime", label: "Horas extra" },
          { key: "incidents", label: "Incidencias", numeric: true },
        ],
        rows: rowsFor.map((e) => {
          const a = agg.get(e.id)!;
          return { code: e.code, name: e.name, dept: e.dept ?? "—", days: a.days, late: a.late, absences: absBy(e.id), incomplete: a.incomplete, worked: fmtMinutes(a.worked), overtime: fmtMinutes(a.overtime), incidents: incBy(e.id) };
        }),
      };
    }
    if (key === "horas") {
      let tw = 0, te = 0, to = 0;
      const rows = rowsFor.map((e) => {
        const a = agg.get(e.id)!;
        tw += a.worked; te += a.expected; to += a.overtime;
        return { code: e.code, name: e.name, dept: e.dept ?? "—", days: a.days, presence: fmtMinutes(a.presence), lunch: fmtMinutes(a.lunch), worked: fmtMinutes(a.worked), workedH: +(a.worked / 60).toFixed(2), expected: fmtMinutes(a.expected), overtime: fmtMinutes(a.overtime) };
      });
      return {
        ...base,
        columns: [
          { key: "code", label: "Código" },
          { key: "name", label: "Colaborador" },
          { key: "dept", label: "Departamento" },
          { key: "days", label: "Días", numeric: true },
          { key: "presence", label: "Presencia" },
          { key: "lunch", label: "Almuerzo" },
          { key: "worked", label: "Trabajado efectivo" },
          { key: "workedH", label: "Horas (decimal)", numeric: true },
          { key: "expected", label: "Esperado" },
          { key: "overtime", label: "Horas extra" },
        ],
        rows,
        totals: { name: "Total", worked: fmtMinutes(tw), workedH: +(tw / 60).toFixed(2), expected: fmtMinutes(te), overtime: fmtMinutes(to) },
      };
    }
    return {
      ...base,
      columns: [
        { key: "code", label: "Código" },
        { key: "name", label: "Colaborador" },
        { key: "dept", label: "Departamento" },
        { key: "days", label: "Días con entrada", numeric: true },
        { key: "onTime", label: "Puntuales", numeric: true },
        { key: "late", label: "Tardanzas", numeric: true },
        { key: "lateMin", label: "Minutos de tardanza", numeric: true },
        { key: "early", label: "Salidas anticipadas", numeric: true },
        { key: "pct", label: "% Puntualidad" },
      ],
      rows: rowsFor.map((e) => {
        const a = agg.get(e.id)!;
        return { code: e.code, name: e.name, dept: e.dept ?? "—", days: a.days, onTime: a.days - a.late, late: a.late, lateMin: a.lateMin, early: a.early, pct: pct(a.days - a.late, a.days) };
      }),
    };
  }

  if (key === "individual" || key === "tardanzas" || key === "horas_extras") {
    let days = await dayRows(scope, f);
    if (key === "tardanzas") days = days.filter((x) => x.d.lateMinutes > 0);
    if (key === "horas_extras") days = days.filter((x) => x.d.overtimeMinutes > 0);
    const cols: Column[] =
      key === "tardanzas"
        ? [
            { key: "date", label: "Fecha" },
            { key: "name", label: "Colaborador" },
            { key: "dept", label: "Departamento" },
            { key: "scheduled", label: "Horario" },
            { key: "in", label: "Entrada" },
            { key: "lateMin", label: "Minutos tarde", numeric: true },
          ]
        : key === "horas_extras"
          ? [
              { key: "date", label: "Fecha" },
              { key: "name", label: "Colaborador" },
              { key: "dept", label: "Departamento" },
              { key: "in", label: "Entrada" },
              { key: "out", label: "Salida" },
              { key: "worked", label: "Trabajado" },
              { key: "expected", label: "Esperado" },
              { key: "overtimeMin", label: "Minutos extra", numeric: true },
            ]
          : [
              { key: "date", label: "Fecha" },
              { key: "name", label: "Colaborador" },
              { key: "mode", label: "Modalidad" },
              { key: "in", label: "Entrada" },
              { key: "out", label: "Salida" },
              { key: "lunch", label: "Almuerzo" },
              { key: "worked", label: "Trabajado" },
              { key: "lateMin", label: "Tardanza (min)", numeric: true },
              { key: "overtime", label: "Extra" },
              { key: "status", label: "Estado" },
            ];
    return {
      ...base,
      columns: cols,
      rows: days.map(({ d, name, dept }) => ({
        date: d.workDate,
        name,
        dept: dept ?? "—",
        mode: MODE_LABEL[d.workMode],
        scheduled: d.scheduledStart ? fmtTime(d.scheduledStart) : "—",
        in: fmtTime(d.clockInAt),
        out: fmtTime(d.clockOutAt),
        lunch: fmtMinutes(d.lunchMinutes),
        worked: fmtMinutes(d.workedMinutes),
        expected: fmtMinutes(d.expectedMinutes),
        lateMin: d.lateMinutes,
        overtime: fmtMinutes(d.overtimeMinutes),
        overtimeMin: d.overtimeMinutes,
        status: DAY_STATUS[d.status],
      })),
    };
  }

  if (key === "almuerzos") {
    const c = [...employeeConds(scope, f), gte(attendanceDays.workDate, f.from), lte(attendanceDays.workDate, f.to)];
    const rows = await db
      .select({ l: lunchRecords, date: attendanceDays.workDate, name: employees.fullName, dept: departments.name })
      .from(lunchRecords)
      .innerJoin(attendanceDays, eq(attendanceDays.id, lunchRecords.attendanceDayId))
      .innerJoin(employees, eq(employees.id, attendanceDays.employeeId))
      .leftJoin(departments, eq(departments.id, employees.departmentId))
      .where(and(...c))
      .orderBy(asc(attendanceDays.workDate), asc(lunchRecords.startAt));
    return {
      ...base,
      columns: [
        { key: "date", label: "Fecha" },
        { key: "name", label: "Colaborador" },
        { key: "dept", label: "Departamento" },
        { key: "start", label: "Salida" },
        { key: "end", label: "Regreso" },
        { key: "used", label: "Duración (min)", numeric: true },
        { key: "allowed", label: "Permitido (min)", numeric: true },
        { key: "excess", label: "Exceso (min)", numeric: true },
        { key: "status", label: "Estado" },
      ],
      rows: rows.map(({ l, date, name, dept }) => ({
        date,
        name,
        dept: dept ?? "—",
        start: fmtTime(l.startAt),
        end: fmtTime(l.endAt),
        used: l.usedMinutes ?? 0,
        allowed: l.allowedMinutes,
        excess: l.excessMinutes ?? 0,
        status: LUNCH_STATUS[l.status],
      })),
    };
  }

  if (key === "ausencias" || key === "incidencias") {
    const rows = await incidentRows(scope, f, key === "ausencias" ? ["ABSENCE"] : undefined);
    return {
      ...base,
      columns: [
        { key: "date", label: "Fecha" },
        { key: "name", label: "Colaborador" },
        { key: "dept", label: "Departamento" },
        ...(key === "incidencias" ? [{ key: "type", label: "Tipo" }, { key: "minutes", label: "Minutos", numeric: true }] : []),
        { key: "description", label: "Detalle" },
        { key: "status", label: "Estado" },
        { key: "resolution", label: "Resolución" },
      ],
      rows: rows.map(({ i, name, dept }) => ({
        date: i.workDate,
        name,
        dept: dept ?? "—",
        type: INC_LABEL[i.type],
        minutes: i.minutes ?? "",
        description: i.description,
        status: INC_STATUS[i.status],
        resolution: i.resolution ?? "",
      })),
    };
  }

  // permisos
  const c = [...employeeConds(scope, f), lte(leaveRequests.startDate, f.to), gte(leaveRequests.endDate, f.from)];
  const rows = await db
    .select({ r: leaveRequests, type: leaveTypes.name, name: employees.fullName, dept: departments.name })
    .from(leaveRequests)
    .innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.leaveTypeId))
    .innerJoin(employees, eq(employees.id, leaveRequests.employeeId))
    .leftJoin(departments, eq(departments.id, employees.departmentId))
    .where(and(...c))
    .orderBy(desc(leaveRequests.startDate));
  void or;
  return {
    ...base,
    columns: [
      { key: "name", label: "Colaborador" },
      { key: "dept", label: "Departamento" },
      { key: "type", label: "Tipo" },
      { key: "from", label: "Desde" },
      { key: "to", label: "Hasta" },
      { key: "hours", label: "Horario" },
      { key: "reason", label: "Motivo" },
      { key: "status", label: "Estado" },
    ],
    rows: rows.map(({ r, type, name, dept }) => ({
      name,
      dept: dept ?? "—",
      type,
      from: r.startDate,
      to: r.endDate,
      hours: r.startTime ? `${r.startTime}–${r.endTime}` : "Día completo",
      reason: r.reason,
      status: REQ_STATUS[r.status],
    })),
  };
}
