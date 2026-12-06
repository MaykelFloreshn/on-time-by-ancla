/**
 * Automatizaciones periódicas. Las ejecuta el servicio cron de Railway (cada 5 minutos) mediante
 * `npm run cron:tick` o la ruta protegida POST /api/cron/tick (header x-cron-secret).
 * Todas son idempotentes: usan claves de deduplicación, por lo que repetirlas no duplica alertas.
 */
import { and, eq, gte, inArray, isNull, lt, lte } from "drizzle-orm";
import { db } from "@/db";
import {
  attendanceDays,
  automationRuns,
  employees,
  leaveRequests,
  leaveTypes,
  lunchRecords,
  notificationRules,
} from "@/db/schema";
import { getSettings } from "./settings";
import { createIncident, flagIncompleteDay } from "./attendance/engine";
import { notify, dispatchPendingEmails } from "./notifications";
import { resolveSchedule } from "./schedule";
import { addDaysStr, fmtMinutes, fmtTime, localDateOf, fmtDate } from "./time";
import { formatInTimeZone } from "date-fns-tz";
import { liveBoard, summarize } from "./live";

type Job = "lunch" | "flag" | "entry" | "unclosed" | "absence" | "summary";

export async function runAutomations(now = new Date(), opts: { only?: Job[] } = {}) {
  const run = (j: Job) => !opts.only || opts.only.includes(j);
  const settings = await getSettings();
  const rules = Object.fromEntries((await db.select().from(notificationRules)).map((r) => [r.type, r]));
  const tz = settings.timezone;
  const today = localDateOf(now, tz);
  const stats: Record<string, number> = {};

  // 1) Almuerzos próximos a exceder / excedidos
  if (run("lunch")) {
    const active = await db
      .select({ l: lunchRecords, employeeId: attendanceDays.employeeId, fullName: employees.fullName })
      .from(lunchRecords)
      .innerJoin(attendanceDays, eq(attendanceDays.id, lunchRecords.attendanceDayId))
      .innerJoin(employees, eq(employees.id, attendanceDays.employeeId))
      .where(and(isNull(lunchRecords.endAt), eq(attendanceDays.status, "ON_LUNCH")));
    const warn = rules.LUNCH_NEAR?.thresholdMinutes ?? settings.lunchWarningMinutes;
    let n = 0;
    for (const { l, employeeId, fullName } of active) {
      const elapsed = Math.floor((now.getTime() - l.startAt.getTime()) / 60000);
      if (elapsed > l.allowedMinutes) {
        n += await notify(db, {
          type: "LUNCH_EXCEEDED",
          employeeId,
          title: "Almuerzo excedido",
          body: `${fullName}: el almuerzo iniciado a las ${fmtTime(l.startAt, tz)} superó los ${fmtMinutes(l.allowedMinutes)} permitidos. Recuerda registrar tu regreso.`,
          link: "/",
          dedupeBase: `LEXC:${l.id}`,
        });
      } else if (elapsed >= l.allowedMinutes - warn) {
        n += await notify(db, {
          type: "LUNCH_NEAR",
          employeeId,
          title: "Tu almuerzo está por terminar",
          body: `Te quedan ${fmtMinutes(l.allowedMinutes - elapsed)} de tu tiempo de almuerzo de referencia.`,
          link: "/",
          dedupeBase: `LNEAR:${l.id}`,
        });
      }
    }
    stats.lunch = n;
  }

  // 2) Jornadas abiertas demasiado tiempo → INCOMPLETA (sin inventar horas)
  if (run("flag")) {
    const limit = new Date(now.getTime() - settings.autoFlagOpenDayHours * 3600_000);
    const stale = await db.select().from(attendanceDays).where(and(inArray(attendanceDays.status, ["WORKING", "ON_LUNCH", "ON_BREAK"]), lt(attendanceDays.clockInAt, limit)));
    for (const d of stale) await db.transaction((tx) => flagIncompleteDay(tx, d, now));
    stats.flagged = stale.length;
  }

  // 3) Jornada sin cerrar después de la hora de salida
  if (run("unclosed")) {
    const mins = rules.DAY_UNCLOSED?.thresholdMinutes ?? settings.unclosedDayAlertMinutes;
    const open = await db
      .select({ d: attendanceDays, fullName: employees.fullName })
      .from(attendanceDays)
      .innerJoin(employees, eq(employees.id, attendanceDays.employeeId))
      .where(and(inArray(attendanceDays.status, ["WORKING", "ON_LUNCH", "ON_BREAK"]), lt(attendanceDays.scheduledEnd, new Date(now.getTime() - mins * 60000))));
    let n = 0;
    for (const { d, fullName } of open) {
      n += await notify(db, {
        type: "DAY_UNCLOSED",
        employeeId: d.employeeId,
        title: "Jornada sin cerrar",
        body: `${fullName} no ha registrado su salida (horario hasta ${fmtTime(d.scheduledEnd, tz)}).`,
        link: "/",
        dedupeBase: `UNCL:${d.id}`,
      });
    }
    stats.unclosed = n;
  }

  // Empleados activos (para entrada pendiente y ausencias)
  const needEmployees = run("entry") || run("absence");
  const emps = needEmployees ? await db.select().from(employees).where(eq(employees.active, true)) : [];

  async function justifiedLeave(employeeId: string, date: string) {
    const r = await db
      .select({ id: leaveRequests.id, startTime: leaveRequests.startTime })
      .from(leaveRequests)
      .innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.leaveTypeId))
      .where(and(eq(leaveRequests.employeeId, employeeId), eq(leaveRequests.status, "APPROVED"), eq(leaveTypes.justifiesAbsence, true), lte(leaveRequests.startDate, date), gte(leaveRequests.endDate, date)));
    return r.some((x) => !x.startTime);
  }

  // 4) Entrada pendiente
  if (run("entry")) {
    const mins = rules.ENTRY_PENDING?.thresholdMinutes ?? settings.entryPendingAlertMinutes;
    let n = 0;
    const withDay = new Set(
      (await db.select({ e: attendanceDays.employeeId }).from(attendanceDays).where(eq(attendanceDays.workDate, today))).map((x) => x.e),
    );
    for (const e of emps) {
      if (withDay.has(e.id) || e.hireDate > today) continue;
      const sched = await resolveSchedule(db, e.id, today, tz);
      if (!sched.isWorkday || !sched.scheduledStart) continue;
      const due = sched.scheduledStart.getTime() + mins * 60000;
      if (now.getTime() < due || now.getTime() > (sched.scheduledEnd?.getTime() ?? due)) continue;
      if (await justifiedLeave(e.id, today)) continue;
      n += await notify(db, {
        type: "ENTRY_PENDING",
        employeeId: e.id,
        title: "Entrada pendiente",
        body: `${e.fullName}: no se ha registrado tu entrada de hoy (horario ${sched.startTime}).`,
        link: "/",
        dedupeBase: `ENTRY:${e.id}:${today}`,
      });
    }
    stats.entry = n;
  }

  // 5) Ausencias de días anteriores (hasta 3 días atrás, una sola vez por fecha)
  if (run("absence")) {
    let n = 0;
    for (let back = 1; back <= 3; back++) {
      const date = addDaysStr(today, -back);
      const key = `ABSENCE:${date}`;
      const [done] = await db.select().from(automationRuns).where(eq(automationRuns.key, key));
      if (done) continue;
      const withDay = new Set((await db.select({ e: attendanceDays.employeeId }).from(attendanceDays).where(eq(attendanceDays.workDate, date))).map((x) => x.e));
      for (const e of emps) {
        if (withDay.has(e.id) || e.hireDate > date || localDateOf(e.createdAt, tz) > date) continue;
        const sched = await resolveSchedule(db, e.id, date, tz);
        if (!sched.isWorkday) continue;
        if (await justifiedLeave(e.id, date)) continue;
        const id = await db.transaction((tx) =>
          createIncident(tx, { employeeId: e.id, workDate: date, type: "ABSENCE", description: `Sin marcaciones el ${fmtDate(date, tz)} (día laboral).`, dedupeKey: `ABS:${e.id}:${date}` }),
        );
        if (id) n++;
      }
      await db.insert(automationRuns).values({ key }).onConflictDoNothing();
    }
    stats.absences = n;
  }

  // 6) Resumen diario para Gerencia
  if (run("summary")) {
    const rule = rules.DAILY_SUMMARY;
    const sendAt = rule?.sendTime ?? "18:00";
    const localHm = formatInTimeZone(now, tz, "HH:mm");
    const key = `DAILY_SUMMARY:${today}`;
    if (rule?.enabled !== false && localHm >= sendAt) {
      const inserted = await db.insert(automationRuns).values({ key }).onConflictDoNothing().returning();
      if (inserted.length) {
        const rows = await liveBoard({ all: true }, today, now);
        const s = summarize(rows);
        const lunchesExceeded = await db
          .select({ id: lunchRecords.id })
          .from(lunchRecords)
          .innerJoin(attendanceDays, eq(attendanceDays.id, lunchRecords.attendanceDayId))
          .where(and(eq(attendanceDays.workDate, today), eq(lunchRecords.status, "EXCEEDED")));
        const body = [
          `Resumen de asistencia — ${fmtDate(today, tz)}`,
          `Colaboradores: ${s.total}`,
          `Presenciales: ${s.presentes} · Remotos: ${s.remotos} · Externos: ${s.externos}`,
          `Jornadas finalizadas: ${s.finalizadas} · Incompletas: ${s.incompletas}`,
          `Ausentes: ${s.ausentes} · Con permiso: ${s.permisos}`,
          `Tardanzas: ${s.tardanzas} · Almuerzos excedidos: ${lunchesExceeded.length}`,
        ].join("\n");
        stats.summary = await notify(db, { type: "DAILY_SUMMARY", title: `Resumen diario ${today}`, body, link: "/admin", dedupeBase: key });
      }
    }
  }

  stats.emails = await dispatchPendingEmails();
  return stats;
}
