/** Resolución de horario y duración de almuerzo aplicable a un colaborador en una fecha. */
import { and, desc, eq, gte, inArray, isNull, lte, or } from "drizzle-orm";
import type { DbOrTx } from "@/db";
import {
  departments,
  employees,
  lunchExceptions,
  scheduleAssignments,
  scheduleDays,
  schedules,
  workGroupMembers,
  type CompanySettings,
} from "@/db/schema";
import { localDateTimeToInstant, localWeekday, addDaysStr } from "./time";

export type ResolvedSchedule = {
  scheduleId: string | null;
  scheduleName: string | null;
  isWorkday: boolean;
  startTime: string | null;
  endTime: string | null;
  includesLunch: boolean;
  toleranceMinutes: number;
  scheduleLunchMinutes: number | null;
  scheduledStart: Date | null;
  scheduledEnd: Date | null;
};

const activeOn = (dateStr: string) =>
  and(lte(scheduleAssignments.startDate, dateStr), or(isNull(scheduleAssignments.endDate), gte(scheduleAssignments.endDate, dateStr)));

/** Prioridad: asignación individual > grupo de trabajo > departamento. La más reciente gana dentro de cada nivel. */
export async function resolveSchedule(tx: DbOrTx, employeeId: string, dateStr: string, tz?: string): Promise<ResolvedSchedule> {
  const [emp] = await tx.select({ departmentId: employees.departmentId }).from(employees).where(eq(employees.id, employeeId));
  const groups = await tx.select({ id: workGroupMembers.workGroupId }).from(workGroupMembers).where(eq(workGroupMembers.employeeId, employeeId));

  const candidates = [
    () => tx.select().from(scheduleAssignments).where(and(eq(scheduleAssignments.employeeId, employeeId), activeOn(dateStr))).orderBy(desc(scheduleAssignments.startDate)).limit(1),
    () =>
      groups.length
        ? tx.select().from(scheduleAssignments).where(and(inArray(scheduleAssignments.workGroupId, groups.map((g) => g.id)), activeOn(dateStr))).orderBy(desc(scheduleAssignments.startDate)).limit(1)
        : Promise.resolve([]),
    () =>
      emp?.departmentId
        ? tx.select().from(scheduleAssignments).where(and(eq(scheduleAssignments.departmentId, emp.departmentId), activeOn(dateStr))).orderBy(desc(scheduleAssignments.startDate)).limit(1)
        : Promise.resolve([]),
  ];

  let scheduleId: string | null = null;
  for (const q of candidates) {
    const r = await q();
    if (r[0]) {
      scheduleId = r[0].scheduleId;
      break;
    }
  }
  const empty: ResolvedSchedule = {
    scheduleId: null,
    scheduleName: null,
    isWorkday: false,
    startTime: null,
    endTime: null,
    includesLunch: true,
    toleranceMinutes: 0,
    scheduleLunchMinutes: null,
    scheduledStart: null,
    scheduledEnd: null,
  };
  if (!scheduleId) return empty;
  const [s] = await tx.select().from(schedules).where(and(eq(schedules.id, scheduleId), eq(schedules.active, true)));
  if (!s) return empty;
  const [day] = await tx.select().from(scheduleDays).where(and(eq(scheduleDays.scheduleId, s.id), eq(scheduleDays.weekday, localWeekday(dateStr))));
  const isWorkday = Boolean(day?.isWorkday && day.startTime && day.endTime);
  let scheduledStart: Date | null = null;
  let scheduledEnd: Date | null = null;
  if (isWorkday) {
    scheduledStart = localDateTimeToInstant(dateStr, day!.startTime!, tz);
    // Turnos que cruzan medianoche: la salida pertenece al día siguiente.
    const endDate = day!.endTime! <= day!.startTime! ? addDaysStr(dateStr, 1) : dateStr;
    scheduledEnd = localDateTimeToInstant(endDate, day!.endTime!, tz);
  }
  return {
    scheduleId: s.id,
    scheduleName: s.name,
    isWorkday,
    startTime: isWorkday ? day!.startTime : null,
    endTime: isWorkday ? day!.endTime : null,
    includesLunch: day?.includesLunch ?? true,
    toleranceMinutes: s.toleranceMinutes,
    scheduleLunchMinutes: s.lunchMinutes,
    scheduledStart,
    scheduledEnd,
  };
}

/**
 * Duración de almuerzo permitida. Prioridad:
 * excepción autorizada vigente > duración individual > departamento > horario > valor de la empresa.
 */
export async function resolveLunchAllowed(
  tx: DbOrTx,
  employeeId: string,
  dateStr: string,
  sched: Pick<ResolvedSchedule, "scheduleLunchMinutes">,
  settings: Pick<CompanySettings, "defaultLunchMinutes">,
): Promise<{ minutes: number; source: "EXCEPCION" | "INDIVIDUAL" | "DEPARTAMENTO" | "HORARIO" | "EMPRESA" }> {
  const [exc] = await tx
    .select()
    .from(lunchExceptions)
    .where(and(eq(lunchExceptions.employeeId, employeeId), lte(lunchExceptions.startDate, dateStr), gte(lunchExceptions.endDate, dateStr)))
    .orderBy(desc(lunchExceptions.createdAt))
    .limit(1);
  if (exc) return { minutes: exc.minutes, source: "EXCEPCION" };
  const [emp] = await tx
    .select({ override: employees.lunchMinutesOverride, dept: departments.lunchMinutes })
    .from(employees)
    .leftJoin(departments, eq(departments.id, employees.departmentId))
    .where(eq(employees.id, employeeId));
  if (emp?.override != null) return { minutes: emp.override, source: "INDIVIDUAL" };
  if (emp?.dept != null) return { minutes: emp.dept, source: "DEPARTAMENTO" };
  if (sched.scheduleLunchMinutes != null) return { minutes: sched.scheduleLunchMinutes, source: "HORARIO" };
  return { minutes: settings.defaultLunchMinutes, source: "EMPRESA" };
}

export function expectedMinutesFor(sched: ResolvedSchedule, lunchAllowed: number): number {
  if (!sched.isWorkday || !sched.scheduledStart || !sched.scheduledEnd) return 0;
  const span = Math.floor((sched.scheduledEnd.getTime() - sched.scheduledStart.getTime()) / 60000);
  return Math.max(0, span - (sched.includesLunch ? lunchAllowed : 0));
}
