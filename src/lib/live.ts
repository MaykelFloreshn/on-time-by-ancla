/** Estado en vivo de la organización (o del equipo) para una fecha. */
import { and, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import { db } from "@/db";
import {
  attendanceDays,
  breakRecords,
  departments,
  employees,
  externalActivities,
  leaveRequests,
  leaveTypes,
  lunchRecords,
  positions,
  type AttendanceDay,
  type WorkMode,
} from "@/db/schema";
import { resolveSchedule, type ResolvedSchedule } from "./schedule";
import type { Scope } from "./scope";
import { getSettings } from "./settings";

export type LiveStatus = "PRESENTE" | "ALMUERZO" | "SALIDA_TEMPORAL" | "FINALIZADA" | "INCOMPLETA" | "AUSENTE" | "PENDIENTE" | "PERMISO" | "LIBRE";

export const LIVE_LABEL: Record<LiveStatus, string> = {
  PRESENTE: "Trabajando",
  ALMUERZO: "En almuerzo",
  SALIDA_TEMPORAL: "Salida temporal",
  FINALIZADA: "Jornada finalizada",
  INCOMPLETA: "Incompleta",
  AUSENTE: "Ausente",
  PENDIENTE: "Sin marcar",
  PERMISO: "Con permiso",
  LIBRE: "Día libre",
};

export type LiveRow = {
  employeeId: string;
  fullName: string;
  employeeCode: string;
  photoFileId: string | null;
  departmentId: string | null;
  departmentName: string | null;
  positionName: string | null;
  assignedMode: WorkMode;
  status: LiveStatus;
  day: AttendanceDay | null;
  workMode: WorkMode | null;
  workedMinutes: number;
  schedule: ResolvedSchedule;
  leaveName: string | null;
  lunch: { id: string; startAt: Date; allowedMinutes: number; elapsedMinutes: number; status: string } | null;
  external: { client: string | null; project: string | null; activityType: string } | null;
};

export async function liveBoard(scope: Scope, date: string, now: Date, filters: { departmentId?: string; mode?: WorkMode; employeeId?: string } = {}): Promise<LiveRow[]> {
  const settings = await getSettings();
  if (!scope.all && scope.employeeIds.length === 0) return [];
  const conds = [eq(employees.active, true)];
  if (!scope.all) conds.push(inArray(employees.id, scope.employeeIds));
  if (filters.departmentId) conds.push(eq(employees.departmentId, filters.departmentId));
  if (filters.employeeId) conds.push(eq(employees.id, filters.employeeId));
  const emps = await db
    .select({
      id: employees.id,
      fullName: employees.fullName,
      employeeCode: employees.employeeCode,
      photoFileId: employees.photoFileId,
      departmentId: employees.departmentId,
      departmentName: departments.name,
      positionName: positions.name,
      workMode: employees.workMode,
      hireDate: employees.hireDate,
    })
    .from(employees)
    .leftJoin(departments, eq(departments.id, employees.departmentId))
    .leftJoin(positions, eq(positions.id, employees.positionId))
    .where(and(...conds))
    .orderBy(employees.fullName);
  if (!emps.length) return [];
  const ids = emps.map((e) => e.id);

  const days = await db.select().from(attendanceDays).where(and(inArray(attendanceDays.employeeId, ids), eq(attendanceDays.workDate, date)));
  // Jornadas abiertas de días anteriores (turnos nocturnos o salida pendiente) también cuentan como activas hoy.
  const openDays = await db.select().from(attendanceDays).where(and(inArray(attendanceDays.employeeId, ids), inArray(attendanceDays.status, ["WORKING", "ON_LUNCH", "ON_BREAK"])));
  const dayByEmp = new Map<string, AttendanceDay>();
  days.forEach((d) => dayByEmp.set(d.employeeId, d));
  openDays.forEach((d) => (!dayByEmp.has(d.employeeId) || d.workDate === date) && dayByEmp.set(d.employeeId, d));
  const dayIds = [...dayByEmp.values()].map((d) => d.id);

  const lunches = dayIds.length ? await db.select().from(lunchRecords).where(and(inArray(lunchRecords.attendanceDayId, dayIds), isNull(lunchRecords.endAt))) : [];
  const exts = dayIds.length ? await db.select().from(externalActivities).where(inArray(externalActivities.attendanceDayId, dayIds)) : [];
  const leaves = await db
    .select({ employeeId: leaveRequests.employeeId, name: leaveTypes.name, startTime: leaveRequests.startTime })
    .from(leaveRequests)
    .innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.leaveTypeId))
    .where(and(inArray(leaveRequests.employeeId, ids), eq(leaveRequests.status, "APPROVED"), eq(leaveTypes.justifiesAbsence, true), lte(leaveRequests.startDate, date), gte(leaveRequests.endDate, date)));
  void breakRecords;

  const rows: LiveRow[] = [];
  for (const e of emps) {
    const day = dayByEmp.get(e.id) ?? null;
    const schedule = await resolveSchedule(db, e.id, date, settings.timezone);
    const leave = leaves.find((l) => l.employeeId === e.id && !l.startTime) ?? null; // permisos de día completo
    let status: LiveStatus;
    if (day) {
      status = ({ WORKING: "PRESENTE", ON_LUNCH: "ALMUERZO", ON_BREAK: "SALIDA_TEMPORAL", CLOSED: "FINALIZADA", INCOMPLETE: "INCOMPLETA" } as const)[day.status];
    } else if (leave) status = "PERMISO";
    else if (!schedule.isWorkday) status = "LIBRE";
    else if (e.hireDate > date) status = "LIBRE";
    else if (schedule.scheduledStart && now.getTime() > schedule.scheduledStart.getTime() + schedule.toleranceMinutes * 60000) status = "AUSENTE";
    else status = "PENDIENTE";
    const l = day ? lunches.find((x) => x.attendanceDayId === day.id) : undefined;
    const ext = day ? exts.find((x) => x.attendanceDayId === day.id) : undefined;
    let worked = day?.workedMinutes ?? 0;
    if (day && ["WORKING", "ON_LUNCH", "ON_BREAK"].includes(day.status) && day.clockInAt) {
      // Estimación en vivo: presencia hasta ahora menos almuerzo/salidas registradas y el almuerzo en curso.
      const presence = Math.floor((now.getTime() - day.clockInAt.getTime()) / 60000);
      const lunchLive = l ? Math.floor((now.getTime() - l.startAt.getTime()) / 60000) : 0;
      const closedLunch = l ? 0 : day.lunchMinutes;
      worked = Math.max(0, presence - closedLunch - lunchLive - day.breakMinutes);
    }
    rows.push({
      employeeId: e.id,
      fullName: e.fullName,
      employeeCode: e.employeeCode,
      photoFileId: e.photoFileId,
      departmentId: e.departmentId,
      departmentName: e.departmentName,
      positionName: e.positionName,
      assignedMode: e.workMode,
      status,
      day,
      workMode: day?.workMode ?? null,
      workedMinutes: worked,
      schedule,
      leaveName: leave?.name ?? null,
      lunch: l ? { id: l.id, startAt: l.startAt, allowedMinutes: l.allowedMinutes, elapsedMinutes: Math.floor((now.getTime() - l.startAt.getTime()) / 60000), status: l.status } : null,
      external: ext ? { client: ext.client, project: ext.project, activityType: ext.activityType } : null,
    });
  }
  return filters.mode ? rows.filter((r) => (r.workMode ?? r.assignedMode) === filters.mode) : rows;
}

export function summarize(rows: LiveRow[]) {
  const active = rows.filter((r) => r.day);
  return {
    total: rows.length,
    presentes: active.filter((r) => r.workMode === "PRESENCIAL" && ["PRESENTE", "ALMUERZO", "SALIDA_TEMPORAL"].includes(r.status)).length,
    remotos: active.filter((r) => r.workMode === "REMOTO" && ["PRESENTE", "ALMUERZO", "SALIDA_TEMPORAL"].includes(r.status)).length,
    externos: active.filter((r) => r.workMode === "EXTERNO" && ["PRESENTE", "ALMUERZO", "SALIDA_TEMPORAL"].includes(r.status)).length,
    almuerzo: rows.filter((r) => r.status === "ALMUERZO").length,
    ausentes: rows.filter((r) => r.status === "AUSENTE").length,
    pendientes: rows.filter((r) => r.status === "PENDIENTE").length,
    permisos: rows.filter((r) => r.status === "PERMISO").length,
    tardanzas: active.filter((r) => (r.day?.lateMinutes ?? 0) > 0).length,
    finalizadas: rows.filter((r) => r.status === "FINALIZADA").length,
    incompletas: rows.filter((r) => r.status === "INCOMPLETA").length,
  };
}
