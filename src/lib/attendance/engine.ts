/**
 * Motor centralizado de marcaciones.
 *
 * Garantías:
 *  - La hora es SIEMPRE la del servidor (`now` lo inyecta la capa HTTP con new Date()).
 *  - Cada marcación se procesa en una transacción con bloqueo de fila del colaborador (SELECT … FOR UPDATE),
 *    así dos toques simultáneos no pueden producir secuencias inconsistentes.
 *  - Índices únicos parciales en BD respaldan la regla (una entrada/salida vigente, una jornada abierta).
 *  - Las correcciones nunca sobrescriben: anulan el evento original y agregan uno nuevo con trazabilidad.
 */
import { and, asc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { db, type Tx } from "@/db";
import {
  attendanceDays,
  attendanceEvents,
  correctionRequests,
  breakRecords,
  employees,
  externalActivities,
  geofences,
  incidents,
  leaveRequests,
  leaveTypes,
  lunchRecords,
  type AttendanceDay,
  type BreakType,
  type EventType,
  type IncidentType,
  type WorkMode,
} from "@/db/schema";
import { badRequest, conflict, notFound, AppError } from "../errors";
import { getSettings } from "../settings";
import { resolveLunchAllowed, resolveSchedule, expectedMinutesFor } from "../schedule";
import { localDateOf, fmtTime, fmtMinutes, addDaysStr } from "../time";
import { audit } from "../audit";
import type { RequestMeta } from "../request-meta";
import { notify } from "../notifications";
import { computeDay, distanceMeters, invalidTransitionMessage, replayState, sortEvents, TRANSITIONS, EVENT_LABEL, type JourneyState, type DayCalc } from "./calc";

export type PunchInput = {
  employeeId: string;
  actorUserId: string;
  type: EventType;
  now: Date;
  workMode?: WorkMode;
  location?: { latitude: number; longitude: number; accuracy?: number | null } | null;
  notes?: string | null;
  breakInfo?: { breakType: BreakType; reason: string } | null;
  external?: { activityType: string; client?: string | null; project?: string | null; location?: string | null; description: string } | null;
  clientRequestId?: string | null;
  meta?: RequestMeta;
};

export type PunchResult = {
  eventId: string;
  type: EventType;
  occurredAt: Date;
  workDate: string;
  state: JourneyState | "INCOMPLETE";
  message: string;
  warnings: string[];
  duplicate?: boolean;
};

const OPEN_STATUSES = ["WORKING", "ON_LUNCH", "ON_BREAK"] as const;

const CONFIRM: Record<EventType, string> = {
  CLOCK_IN: "¡Listo! Tu entrada fue registrada correctamente",
  LUNCH_START: "¡Listo! Tu salida a almorzar fue registrada correctamente",
  LUNCH_END: "¡Listo! Tu regreso de almuerzo fue registrado correctamente",
  BREAK_START: "¡Listo! Tu salida temporal fue registrada correctamente",
  BREAK_END: "¡Listo! Tu regreso fue registrado correctamente",
  CLOCK_OUT: "¡Listo! Tu salida fue registrada correctamente",
};

async function lockEmployee(tx: Tx, employeeId: string) {
  const r = await tx.execute<{ id: string; active: boolean }>(sql`SELECT id, active FROM employees WHERE id = ${employeeId} FOR UPDATE`);
  const row = r.rows[0];
  if (!row) throw notFound("Colaborador no encontrado");
  if (!row.active) throw new AppError(403, "Tu cuenta de colaborador está inactiva", "EMPLOYEE_INACTIVE");
}

async function validEvents(tx: Tx, dayId: string) {
  return tx
    .select()
    .from(attendanceEvents)
    .where(and(eq(attendanceEvents.attendanceDayId, dayId), isNull(attendanceEvents.voidedAt)))
    .orderBy(asc(attendanceEvents.occurredAt), asc(attendanceEvents.recordedAt));
}

export async function createIncident(
  tx: Tx,
  i: { employeeId: string; dayId?: string | null; workDate: string; type: IncidentType; minutes?: number | null; description: string; dedupeKey: string },
) {
  const inserted = await tx
    .insert(incidents)
    .values({
      employeeId: i.employeeId,
      attendanceDayId: i.dayId ?? null,
      workDate: i.workDate,
      type: i.type,
      minutes: i.minutes ?? null,
      description: i.description,
      dedupeKey: i.dedupeKey,
    })
    .onConflictDoNothing()
    .returning({ id: incidents.id });
  if (inserted.length) {
    await notify(tx, {
      type: "INCIDENT_NEW",
      employeeId: i.employeeId,
      title: "Nueva incidencia",
      body: i.description,
      link: "/admin/incidencias",
      dedupeBase: `INC:${inserted[0].id}`,
    });
  }
  return inserted[0]?.id ?? null;
}

/** Recalcula los totales de una jornada desde sus eventos vigentes y sincroniza almuerzos/salidas e incidencias. */
export async function recomputeDay(tx: Tx, dayId: string, now: Date): Promise<{ day: AttendanceDay; calc: DayCalc }> {
  const [day] = await tx.select().from(attendanceDays).where(eq(attendanceDays.id, dayId));
  if (!day) throw notFound("Jornada no encontrada");
  const events = await validEvents(tx, dayId);
  const existingBreaks = await tx.select().from(breakRecords).where(eq(breakRecords.attendanceDayId, dayId));
  const breakMeta = Object.fromEntries(existingBreaks.map((b) => [b.startEventId, { countsAsWork: b.countsAsWork }]));
  const calc = computeDay(events, day, now, breakMeta);
  if (!calc.valid) throw badRequest(`Secuencia de marcaciones inválida: ${calc.error}`, "INVALID_SEQUENCE");

  // Almuerzos
  const existingLunches = await tx.select().from(lunchRecords).where(eq(lunchRecords.attendanceDayId, dayId));
  const keepLunch = new Set(calc.lunches.map((l) => l.startEventId));
  for (const l of existingLunches) if (!keepLunch.has(l.startEventId)) await tx.delete(lunchRecords).where(eq(lunchRecords.id, l.id));
  for (const seg of calc.lunches) {
    const prev = existingLunches.find((x) => x.startEventId === seg.startEventId);
    const excess = seg.end ? Math.max(0, seg.minutes - day.lunchAllowedMinutes) : null;
    const status = !seg.end ? "ACTIVE" : excess! > 0 ? (prev?.authorizedAt ? "AUTHORIZED" : "EXCEEDED") : "WITHIN";
    const values = {
      endEventId: seg.endEventId,
      startAt: seg.start,
      endAt: seg.end,
      allowedMinutes: day.lunchAllowedMinutes,
      usedMinutes: seg.end ? seg.minutes : null,
      excessMinutes: excess,
      status: status as "ACTIVE" | "WITHIN" | "EXCEEDED" | "AUTHORIZED",
    };
    if (prev) await tx.update(lunchRecords).set(values).where(eq(lunchRecords.id, prev.id));
    else await tx.insert(lunchRecords).values({ attendanceDayId: dayId, startEventId: seg.startEventId, ...values });
  }
  // Salidas temporales
  const keepBreak = new Set(calc.breaks.map((b) => b.startEventId));
  for (const b of existingBreaks) if (!keepBreak.has(b.startEventId)) await tx.delete(breakRecords).where(eq(breakRecords.id, b.id));
  for (const seg of calc.breaks) {
    const prev = existingBreaks.find((x) => x.startEventId === seg.startEventId);
    if (prev) await tx.update(breakRecords).set({ endEventId: seg.endEventId, startAt: seg.start, endAt: seg.end, usedMinutes: seg.end ? seg.minutes : null }).where(eq(breakRecords.id, prev.id));
  }

  let status: AttendanceDay["status"];
  if (calc.state === "CLOSED") status = "CLOSED";
  else if (day.flaggedAt) status = "INCOMPLETE";
  else status = calc.state === "NOT_STARTED" ? "INCOMPLETE" : calc.state;

  const [updated] = await tx
    .update(attendanceDays)
    .set({
      status,
      clockInAt: calc.clockIn,
      clockOutAt: calc.clockOut,
      presenceMinutes: calc.presenceMinutes,
      workedMinutes: calc.workedMinutes,
      lunchMinutes: calc.lunchMinutes,
      breakMinutes: calc.breakMinutes,
      lateMinutes: calc.lateMinutes,
      earlyLeaveMinutes: calc.earlyLeaveMinutes,
      overtimeMinutes: calc.overtimeMinutes,
      lastEventType: calc.lastEvent?.type ?? null,
      lastEventAt: calc.lastEvent?.occurredAt ?? null,
    })
    .where(eq(attendanceDays.id, dayId))
    .returning();

  await syncIncidents(tx, updated, calc);
  return { day: updated, calc };
}

/** Crea o auto-resuelve incidencias derivadas de los cálculos (tardanza, almuerzo excedido, salida anticipada). */
async function syncIncidents(tx: Tx, day: AttendanceDay, calc: DayCalc) {
  const rules: { type: IncidentType; key: string; active: boolean; minutes: number; description: string }[] = [
    {
      type: "LATE",
      key: `LATE:${day.id}`,
      active: calc.lateMinutes > 0,
      minutes: calc.lateMinutes,
      description: `Tardanza de ${fmtMinutes(calc.lateMinutes)} (entrada ${fmtTime(calc.clockIn)}, horario ${fmtTime(day.scheduledStart)}).`,
    },
    {
      type: "EARLY_LEAVE",
      key: `EARLY:${day.id}`,
      active: calc.earlyLeaveMinutes > 0,
      minutes: calc.earlyLeaveMinutes,
      description: `Salida anticipada de ${fmtMinutes(calc.earlyLeaveMinutes)} (salida ${fmtTime(calc.clockOut)}, horario ${fmtTime(day.scheduledEnd)}).`,
    },
    ...calc.lunches
      .filter((l) => l.end)
      .map((l) => {
        const excess = Math.max(0, l.minutes - day.lunchAllowedMinutes);
        return {
          type: "LUNCH_EXCEEDED" as IncidentType,
          key: `LUNCH:${l.startEventId}`,
          active: excess > 0,
          minutes: excess,
          description: `Almuerzo de ${fmtMinutes(l.minutes)} (${fmtTime(l.start)} – ${fmtTime(l.end)}). Permitido: ${fmtMinutes(day.lunchAllowedMinutes)}. Exceso: ${fmtMinutes(excess)}.`,
        };
      }),
  ];
  for (const r of rules) {
    const [existing] = await tx.select().from(incidents).where(eq(incidents.dedupeKey, r.key));
    if (r.active) {
      if (!existing) {
        await createIncident(tx, { employeeId: day.employeeId, dayId: day.id, workDate: day.workDate, type: r.type, minutes: r.minutes, description: r.description, dedupeKey: r.key });
      } else if (existing.status === "OPEN" && existing.minutes !== r.minutes) {
        await tx.update(incidents).set({ minutes: r.minutes, description: r.description }).where(eq(incidents.id, existing.id));
      }
    } else if (existing && existing.status === "OPEN") {
      await tx
        .update(incidents)
        .set({ status: "RESOLVED", resolvedAt: new Date(), resolution: "Resuelta automáticamente: tras la corrección de marcaciones ya no aplica." })
        .where(eq(incidents.id, existing.id));
    }
  }
}

/** Modalidades que el colaborador puede usar hoy: asignadas + concedidas por solicitudes aprobadas. */
export async function allowedModesFor(tx: Tx | typeof db, employeeId: string, workDate: string): Promise<WorkMode[]> {
  const [emp] = await tx.select({ workMode: employees.workMode, allowed: employees.allowedModes }).from(employees).where(eq(employees.id, employeeId));
  const set = new Set<WorkMode>([emp?.workMode ?? "PRESENCIAL", ...(emp?.allowed ?? [])]);
  const granted = await tx
    .select({ mode: leaveTypes.grantsWorkMode })
    .from(leaveRequests)
    .innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.leaveTypeId))
    .where(and(eq(leaveRequests.employeeId, employeeId), eq(leaveRequests.status, "APPROVED"), lte(leaveRequests.startDate, workDate), gte(leaveRequests.endDate, workDate)));
  granted.forEach((g) => g.mode && set.add(g.mode));
  return [...set];
}

async function evaluateGeofence(tx: Tx, loc: PunchInput["location"]) {
  // Sin geocercas activas no hay nada que validar (la política de ubicación no aplica).
  const fences = await tx.select().from(geofences).where(eq(geofences.active, true));
  if (!fences.length) return { result: "NOT_REQUIRED" as const, geofenceId: null, noFences: true };
  if (!loc) return { result: "UNAVAILABLE" as const, geofenceId: null };
  for (const f of fences) {
    const d = distanceMeters(loc.latitude, loc.longitude, f.latitude, f.longitude);
    // Se tolera la imprecisión reportada por el GPS hasta 100 m.
    if (d <= f.radiusMeters + Math.min(loc.accuracy ?? 0, 100)) return { result: "INSIDE" as const, geofenceId: f.id };
  }
  return { result: "OUTSIDE" as const, geofenceId: null };
}

/** Registra una marcación del colaborador. */
export async function punch(input: PunchInput): Promise<PunchResult> {
  const result = await db.transaction(async (tx) => {
    await lockEmployee(tx, input.employeeId);
    const settings = await getSettings(tx);
    const tz = settings.timezone;
    const now = input.now;
    const today = localDateOf(now, tz);
    const warnings: string[] = [];

    // Idempotencia: un mismo toque reenviado no crea dos registros.
    if (input.clientRequestId) {
      const [dup] = await tx.select().from(attendanceEvents).where(eq(attendanceEvents.clientRequestId, input.clientRequestId));
      if (dup) {
        if (dup.employeeId !== input.employeeId) throw conflict("Identificador de solicitud inválido");
        const [d] = await tx.select().from(attendanceDays).where(eq(attendanceDays.id, dup.attendanceDayId));
        return { eventId: dup.id, type: dup.type, occurredAt: dup.occurredAt, workDate: d.workDate, state: d.status === "INCOMPLETE" ? "INCOMPLETE" : (d.status as JourneyState), message: CONFIRM[dup.type], warnings, duplicate: true } satisfies PunchResult;
      }
    }

    const [emp] = await tx.select().from(employees).where(eq(employees.id, input.employeeId));
    let openDay: AttendanceDay | undefined = (await tx
      .select()
      .from(attendanceDays)
      .where(and(eq(attendanceDays.employeeId, input.employeeId), inArray(attendanceDays.status, [...OPEN_STATUSES]))))[0];

    // Si hay una jornada abierta antigua (olvidó marcar salida) y se intenta una nueva entrada,
    // la jornada anterior se marca INCOMPLETA para revisión (nunca se inventa una hora de salida).
    if (openDay && input.type === "CLOCK_IN" && openDay.workDate < today) {
      const hoursOpen = (now.getTime() - (openDay.clockInAt?.getTime() ?? now.getTime())) / 3600_000;
      if (hoursOpen >= settings.autoFlagOpenDayHours) {
        await flagIncompleteDay(tx, openDay, now);
        warnings.push(`Tu jornada del ${openDay.workDate} quedó sin cerrar y fue enviada a revisión. Puedes solicitar una corrección.`);
        openDay = undefined;
      } else {
        throw conflict("Tienes una jornada abierta. Registra tu salida antes de iniciar otra.", "OPEN_DAY");
      }
    }

    let day = openDay;
    let state: JourneyState | "INCOMPLETE" = (day?.status as JourneyState) ?? "NOT_STARTED";

    if (input.type === "CLOCK_IN") {
      if (day) throw conflict(invalidTransitionMessage("WORKING", "CLOCK_IN"), "DUPLICATE_CLOCK_IN");
      const [existingToday] = await tx.select().from(attendanceDays).where(and(eq(attendanceDays.employeeId, input.employeeId), eq(attendanceDays.workDate, today)));
      if (existingToday) {
        throw conflict(
          existingToday.status === "CLOSED" ? "Ya completaste tu jornada de hoy." : "Tu jornada de hoy está en revisión. Solicita una corrección a Recursos Humanos.",
          "DUPLICATE_CLOCK_IN",
        );
      }
      // Modalidad
      const allowed = await allowedModesFor(tx, input.employeeId, today);
      const mode = input.workMode ?? emp.workMode;
      if (!allowed.includes(mode)) throw new AppError(403, "No tienes autorizada esa modalidad para hoy. Solicita autorización.", "MODE_NOT_ALLOWED");
      if (mode === "EXTERNO") {
        if (!input.external?.description?.trim() || !input.external.activityType?.trim()) {
          throw badRequest("Para trabajo externo indica el tipo de actividad y una descripción.", "EXTERNAL_REQUIRED");
        }
      }
      const sched = await resolveSchedule(tx, input.employeeId, today, tz);
      const lunch = await resolveLunchAllowed(tx, input.employeeId, today, sched, settings);
      [day] = await tx
        .insert(attendanceDays)
        .values({
          employeeId: input.employeeId,
          workDate: today,
          workMode: mode,
          status: "WORKING",
          scheduleId: sched.scheduleId,
          scheduledStart: sched.scheduledStart,
          scheduledEnd: sched.scheduledEnd,
          toleranceMinutes: sched.toleranceMinutes,
          lunchAllowedMinutes: lunch.minutes,
          expectedMinutes: expectedMinutesFor(sched, lunch.minutes),
        })
        .returning();
      if (mode === "EXTERNO" && input.external) {
        await tx.insert(externalActivities).values({
          attendanceDayId: day.id,
          activityType: input.external.activityType.trim(),
          client: input.external.client?.trim() || null,
          project: input.external.project?.trim() || null,
          location: input.external.location?.trim() || null,
          description: input.external.description.trim(),
        });
      }
      state = "NOT_STARTED";
    } else {
      if (!day) throw conflict(invalidTransitionMessage("NOT_STARTED", input.type), "NO_ACTIVE_DAY");
      const events = await validEvents(tx, day.id);
      const replay = replayState(events);
      state = replay.state;
      if (!TRANSITIONS[state][input.type]) throw conflict(invalidTransitionMessage(state, input.type), "INVALID_TRANSITION");
      if (input.type === "LUNCH_START" && events.some((e) => e.type === "LUNCH_START")) throw conflict("Ya registraste tu almuerzo de hoy.", "LUNCH_ALREADY_TAKEN");
      if (input.type === "BREAK_START" && (!input.breakInfo?.reason?.trim() || !input.breakInfo.breakType)) {
        throw badRequest("Indica el tipo y el motivo de la salida temporal.", "BREAK_REASON_REQUIRED");
      }
      const last = sortEvents(events).at(-1);
      if (last && now.getTime() < last.occurredAt.getTime()) throw conflict("La hora del servidor es anterior al último movimiento. Inténtalo de nuevo.");
    }

    // Ubicación (solo con consentimiento). Presencial: validación por geocerca según política.
    let geo: { result: "NOT_REQUIRED" | "INSIDE" | "OUTSIDE" | "UNAVAILABLE"; geofenceId: string | null; noFences?: boolean } = { result: "NOT_REQUIRED", geofenceId: null };
    const location = emp.locationConsentAt ? input.location ?? null : null;
    const checkGeo = day.workMode === "PRESENCIAL" && (input.type === "CLOCK_IN" || input.type === "CLOCK_OUT");
    if (checkGeo) {
      geo = await evaluateGeofence(tx, location);
      if (geo.result !== "INSIDE" && !geo.noFences) {
        if (settings.presencialLocationPolicy === "BLOCK") {
          throw new AppError(
            422,
            geo.result === "OUTSIDE" ? "Tu ubicación está fuera de la oficina autorizada. No se registró la marcación." : "No se pudo validar tu ubicación. Activa la ubicación e inténtalo de nuevo.",
            "LOCATION_REQUIRED",
          );
        }
      }
    }

    const [ev] = await tx
      .insert(attendanceEvents)
      .values({
        attendanceDayId: day.id,
        employeeId: input.employeeId,
        type: input.type,
        occurredAt: now,
        recordedAt: now,
        timezone: tz,
        workMode: day.workMode,
        latitude: location?.latitude ?? null,
        longitude: location?.longitude ?? null,
        accuracyMeters: location?.accuracy ?? null,
        geofenceResult: geo.result,
        geofenceId: geo.geofenceId,
        notes: input.notes?.trim() || null,
        ip: input.meta?.ip ?? null,
        userAgent: input.meta?.userAgent ?? null,
        source: "EMPLOYEE",
        createdById: input.actorUserId,
        clientRequestId: input.clientRequestId ?? null,
      })
      .returning();

    if (input.type === "BREAK_START" && input.breakInfo) {
      const countsAsWork = input.breakInfo.breakType === "TRABAJO" || input.breakInfo.breakType === "REUNION";
      const needsApproval = !countsAsWork && settings.personalBreakNeedsApproval;
      await tx.insert(breakRecords).values({
        attendanceDayId: day.id,
        startEventId: ev.id,
        startAt: now,
        breakType: input.breakInfo.breakType,
        reason: input.breakInfo.reason.trim(),
        countsAsWork,
        authorizationStatus: needsApproval ? "PENDING" : "NOT_REQUIRED",
      });
      if (needsApproval) {
        await notify(tx, {
          type: "BREAK_PENDING",
          employeeId: input.employeeId,
          title: "Salida temporal por revisar",
          body: `${emp.fullName} registró una salida temporal (${input.breakInfo.reason.trim()}) a las ${fmtTime(now, tz)}.`,
          link: "/admin/solicitudes?tab=salidas",
          dedupeBase: `BRK:${ev.id}`,
        });
      }
    }

    if (checkGeo && geo.result !== "INSIDE" && !geo.noFences && settings.presencialLocationPolicy === "INCIDENT") {
      await createIncident(tx, {
        employeeId: input.employeeId,
        dayId: day.id,
        workDate: day.workDate,
        type: "LOCATION_UNVERIFIED",
        description: `${EVENT_LABEL[input.type]} presencial ${geo.result === "OUTSIDE" ? "fuera de la geocerca" : "sin ubicación verificable"} (${fmtTime(now, tz)}).`,
        dedupeKey: `LOC:${ev.id}`,
      });
      warnings.push("No se pudo validar tu ubicación; la marcación quedó registrada y se envió a revisión.");
    }

    const { day: updated, calc } = await recomputeDay(tx, day.id, now);

    if (input.type === "CLOCK_IN" && calc.lateMinutes > 0) {
      await notify(tx, {
        type: "LATE",
        employeeId: input.employeeId,
        title: "Tardanza registrada",
        body: `${emp.fullName} registró su entrada a las ${fmtTime(now, tz)} (${fmtMinutes(calc.lateMinutes)} después del horario).`,
        link: "/admin/asistencia",
        dedupeBase: `LATE:${updated.id}`,
      });
    }
    if (input.type === "LUNCH_END") {
      const l = calc.lunches.at(-1);
      if (l && l.minutes > updated.lunchAllowedMinutes) {
        warnings.push(`Tu almuerzo duró ${fmtMinutes(l.minutes)}; excediste ${fmtMinutes(l.minutes - updated.lunchAllowedMinutes)} el tiempo de referencia.`);
      }
    }

    await audit(
      {
        actorUserId: input.actorUserId,
        action: "PUNCH",
        entity: "attendance_event",
        entityId: ev.id,
        after: { type: ev.type, occurredAt: ev.occurredAt, workDate: updated.workDate, workMode: ev.workMode, geofence: ev.geofenceResult },
        meta: input.meta,
      },
      tx,
    );

    return {
      eventId: ev.id,
      type: ev.type,
      occurredAt: ev.occurredAt,
      workDate: updated.workDate,
      state: updated.status === "INCOMPLETE" ? "INCOMPLETE" : (updated.status as JourneyState),
      message: CONFIRM[ev.type],
      warnings,
    } satisfies PunchResult;
  });
  return result;
}

/** Marca una jornada abierta como INCOMPLETA (no inventa horas). Crea la incidencia correspondiente. */
export async function flagIncompleteDay(tx: Tx, day: AttendanceDay, now: Date) {
  if (!OPEN_STATUSES.includes(day.status as (typeof OPEN_STATUSES)[number])) return;
  const type: IncidentType = day.status === "ON_LUNCH" ? "MISSING_LUNCH_RETURN" : day.status === "ON_BREAK" ? "MISSING_BREAK_RETURN" : "UNCLOSED_DAY";
  const desc =
    type === "MISSING_LUNCH_RETURN"
      ? `No registró el regreso de almuerzo ni la salida del ${day.workDate}. La jornada quedó incompleta para revisión.`
      : type === "MISSING_BREAK_RETURN"
        ? `No registró el regreso de su salida temporal ni la salida del ${day.workDate}.`
        : `No registró su salida del ${day.workDate}. La jornada quedó incompleta para revisión.`;
  await tx.update(attendanceDays).set({ status: "INCOMPLETE", flaggedAt: now }).where(eq(attendanceDays.id, day.id));
  await createIncident(tx, { employeeId: day.employeeId, dayId: day.id, workDate: day.workDate, type, description: desc, dedupeKey: `UNCLOSED:${day.id}` });
  await audit({ actorUserId: null, action: "DAY_FLAGGED_INCOMPLETE", entity: "attendance_day", entityId: day.id, before: { status: day.status }, after: { status: "INCOMPLETE", incident: type } }, tx);
}

// ───────────────────────── Correcciones ─────────────────────────

export type CorrectionInput = {
  dayId: string;
  actorUserId: string;
  reason: string;
  now: Date;
  meta?: RequestMeta;
} & (
  | { action: "ADD"; type: EventType; at: Date; breakInfo?: { breakType: BreakType; reason: string } }
  | { action: "REPLACE"; targetEventId: string; at: Date }
  | { action: "VOID"; targetEventId: string }
);

/**
 * Aplica una corrección administrativa dentro de una transacción.
 * El evento original NUNCA se borra: se marca como anulado (voided) con usuario, fecha y motivo.
 */
export async function applyCorrection(input: CorrectionInput, txIn?: Tx): Promise<{ newEventId: string | null }> {
  const run = async (tx: Tx) => {
    if (!input.reason?.trim() || input.reason.trim().length < 5) throw badRequest("El motivo de la corrección es obligatorio (mínimo 5 caracteres).");
    const [day] = await tx.select().from(attendanceDays).where(eq(attendanceDays.id, input.dayId));
    if (!day) throw notFound("Jornada no encontrada");
    await lockEmployee(tx, day.employeeId);
    const before = await validEvents(tx, day.id);

    if ("at" in input) {
      if (input.at.getTime() > input.now.getTime()) throw badRequest("No se puede registrar una hora futura.");
      const min = new Date(`${addDaysStr(day.workDate, -1)}T00:00:00Z`).getTime();
      const max = new Date(`${addDaysStr(day.workDate, 2)}T12:00:00Z`).getTime();
      if (input.at.getTime() < min || input.at.getTime() > max) throw badRequest("La hora corregida debe corresponder a la fecha de la jornada.");
    }

    let newEventId: string | null = null;
    let target: (typeof before)[number] | undefined;
    if (input.action !== "ADD") {
      target = before.find((e) => e.id === input.targetEventId);
      if (!target) throw notFound("El evento a corregir no existe o ya fue anulado");
      await tx.update(attendanceEvents).set({ voidedAt: input.now, voidedById: input.actorUserId, voidReason: input.reason.trim() }).where(eq(attendanceEvents.id, target.id));
    }
    if (input.action === "ADD" || input.action === "REPLACE") {
      const type = input.action === "ADD" ? input.type : target!.type;
      const [ev] = await tx
        .insert(attendanceEvents)
        .values({
          attendanceDayId: day.id,
          employeeId: day.employeeId,
          type,
          occurredAt: input.at,
          recordedAt: input.now,
          workMode: day.workMode,
          source: "ADMIN_CORRECTION",
          createdById: input.actorUserId,
          notes: `Corrección: ${input.reason.trim()}`,
          correctsEventId: target?.id ?? null,
          geofenceResult: "NOT_REQUIRED",
          ip: input.meta?.ip ?? null,
          userAgent: input.meta?.userAgent ?? null,
        })
        .returning();
      newEventId = ev.id;
      if (type === "BREAK_START") {
        if (target) {
          // Conserva tipo/motivo/autorización de la salida original.
          await tx.update(breakRecords).set({ startEventId: ev.id, startAt: ev.occurredAt }).where(eq(breakRecords.startEventId, target.id));
        } else {
          const bi = input.action === "ADD" ? input.breakInfo : undefined;
          await tx.insert(breakRecords).values({
            attendanceDayId: day.id,
            startEventId: ev.id,
            startAt: ev.occurredAt,
            breakType: bi?.breakType ?? "OTRO",
            reason: bi?.reason ?? input.reason.trim(),
            authorizationStatus: "APPROVED",
            reviewedById: input.actorUserId,
            reviewedAt: input.now,
            reviewNote: "Registrada por corrección administrativa",
          });
        }
      }
      if (type === "LUNCH_START" && target) {
        await tx.update(lunchRecords).set({ startEventId: ev.id }).where(eq(lunchRecords.startEventId, target.id));
      }
    }

    // Si se corrige una jornada INCOMPLETA y ahora tiene salida, se cierra. Si no, sigue en revisión.
    const after = await validEvents(tx, day.id);
    const check = replayState(after);
    if (!check.valid) throw badRequest(`La corrección produce una secuencia inválida: ${check.error}`, "INVALID_SEQUENCE");
    if (day.status === "INCOMPLETE" && check.state !== "CLOSED") {
      // sigue incompleta; mantener flaggedAt
    }
    const { day: updated } = await recomputeDay(tx, day.id, input.now);

    // Cierra incidencias de jornada sin cerrar si quedó completa.
    if (updated.status === "CLOSED") {
      await tx
        .update(incidents)
        .set({ status: "RESOLVED", resolvedAt: input.now, resolvedById: input.actorUserId, resolution: `Corregida: ${input.reason.trim()}` })
        .where(and(eq(incidents.attendanceDayId, day.id), inArray(incidents.type, ["UNCLOSED_DAY", "MISSING_LUNCH_RETURN", "MISSING_BREAK_RETURN"]), eq(incidents.status, "OPEN")));
    }

    await audit(
      {
        actorUserId: input.actorUserId,
        action: "ATTENDANCE_CORRECTION",
        entity: "attendance_day",
        entityId: day.id,
        before: { status: day.status, events: before.map((e) => ({ id: e.id, type: e.type, at: e.occurredAt })), original: target ? { id: target.id, type: target.type, at: target.occurredAt } : null },
        after: {
          action: input.action,
          applied: newEventId ? { id: newEventId, at: "at" in input ? input.at : null } : null,
          reason: input.reason.trim(),
          status: updated.status,
          workedMinutes: updated.workedMinutes,
        },
        meta: input.meta,
      },
      tx,
    );
    return { newEventId };
  };
  return txIn ? run(txIn) : db.transaction(run);
}

/** Crea una jornada manual (p.ej. el colaborador olvidó marcar entrada). Requiere motivo; queda auditada. */
export async function createManualDay(input: {
  employeeId: string;
  workDate: string;
  workMode: WorkMode;
  clockIn: Date;
  actorUserId: string;
  reason: string;
  now: Date;
  meta?: RequestMeta;
}) {
  return db.transaction(async (tx) => {
    await lockEmployee(tx, input.employeeId);
    if (!input.reason?.trim() || input.reason.trim().length < 5) throw badRequest("El motivo es obligatorio.");
    const [exists] = await tx.select().from(attendanceDays).where(and(eq(attendanceDays.employeeId, input.employeeId), eq(attendanceDays.workDate, input.workDate)));
    if (exists) throw conflict("Ya existe una jornada para esa fecha. Corrige sus marcaciones.");
    if (localDateOf(input.clockIn) !== input.workDate) throw badRequest("La hora de entrada debe corresponder a la fecha indicada.");
    if (input.clockIn > input.now) throw badRequest("No se puede registrar una hora futura.");
    const settings = await getSettings(tx);
    const sched = await resolveSchedule(tx, input.employeeId, input.workDate, settings.timezone);
    const lunch = await resolveLunchAllowed(tx, input.employeeId, input.workDate, sched, settings);
    const [day] = await tx
      .insert(attendanceDays)
      .values({
        employeeId: input.employeeId,
        workDate: input.workDate,
        workMode: input.workMode,
        status: "INCOMPLETE",
        flaggedAt: input.now,
        scheduleId: sched.scheduleId,
        scheduledStart: sched.scheduledStart,
        scheduledEnd: sched.scheduledEnd,
        toleranceMinutes: sched.toleranceMinutes,
        lunchAllowedMinutes: lunch.minutes,
        expectedMinutes: expectedMinutesFor(sched, lunch.minutes),
      })
      .returning();
    await applyCorrection({ action: "ADD", type: "CLOCK_IN", at: input.clockIn, dayId: day.id, actorUserId: input.actorUserId, reason: input.reason, now: input.now, meta: input.meta }, tx);
    // Si era una ausencia registrada, se resuelve.
    await tx
      .update(incidents)
      .set({ status: "RESOLVED", resolvedAt: input.now, resolvedById: input.actorUserId, resolution: `Jornada registrada manualmente: ${input.reason.trim()}` })
      .where(and(eq(incidents.employeeId, input.employeeId), eq(incidents.workDate, input.workDate), eq(incidents.type, "ABSENCE"), eq(incidents.status, "OPEN")));
    return day.id;
  });
}

/** Estado actual de la jornada del colaborador (para el dashboard). */
export async function getTodayStatus(employeeId: string, now: Date) {
  const settings = await getSettings();
  const tz = settings.timezone;
  const today = localDateOf(now, tz);
  const [open] = await db
    .select()
    .from(attendanceDays)
    .where(and(eq(attendanceDays.employeeId, employeeId), inArray(attendanceDays.status, [...OPEN_STATUSES])));
  const [todayRow] = open ? [open] : await db.select().from(attendanceDays).where(and(eq(attendanceDays.employeeId, employeeId), eq(attendanceDays.workDate, today)));
  const sched = await resolveSchedule(db, employeeId, today, tz);
  const lunch = await resolveLunchAllowed(db, employeeId, today, sched, settings);
  const allowedModes = await allowedModesFor(db, employeeId, today);
  if (!todayRow) {
    return {
      today,
      day: null,
      state: "NOT_STARTED" as JourneyState | "INCOMPLETE",
      events: [],
      calc: null,
      schedule: sched,
      lunchAllowedMinutes: lunch.minutes,
      lunchSource: lunch.source,
      allowedModes,
      activeBreak: null,
      external: null,
    };
  }
  const events = await db
    .select()
    .from(attendanceEvents)
    .where(and(eq(attendanceEvents.attendanceDayId, todayRow.id), isNull(attendanceEvents.voidedAt)))
    .orderBy(asc(attendanceEvents.occurredAt));
  const brs = await db.select().from(breakRecords).where(eq(breakRecords.attendanceDayId, todayRow.id));
  const calc = computeDay(events, todayRow, now, Object.fromEntries(brs.map((b) => [b.startEventId, { countsAsWork: b.countsAsWork }])));
  const [ext] = await db.select().from(externalActivities).where(eq(externalActivities.attendanceDayId, todayRow.id));
  return {
    today,
    day: todayRow,
    state: (todayRow.status === "INCOMPLETE" ? "INCOMPLETE" : todayRow.status) as JourneyState | "INCOMPLETE",
    events,
    calc,
    schedule: sched,
    lunchAllowedMinutes: todayRow.lunchAllowedMinutes,
    lunchSource: lunch.source,
    allowedModes,
    activeBreak: brs.find((b) => !b.endAt) ?? null,
    external: ext ?? null,
  };
}

/**
 * Elimina una jornada completa (solo Superadministrador). Pensado para pruebas o registros creados por error.
 * Antes de borrar, guarda en la auditoría una copia íntegra de todo lo eliminado, el motivo, el usuario y la fecha.
 */
export async function deleteAttendanceDay(input: { dayId: string; actorUserId: string; reason: string; meta?: RequestMeta }) {
  const reason = input.reason?.trim() ?? "";
  if (reason.length < 10) throw badRequest("Justifica la eliminación (mínimo 10 caracteres).");
  return db.transaction(async (tx) => {
    const [day] = await tx.select().from(attendanceDays).where(eq(attendanceDays.id, input.dayId));
    if (!day) throw notFound("Jornada no encontrada");
    await lockEmployee(tx, day.employeeId).catch((e) => {
      // Un colaborador inactivo también puede tener jornadas de prueba que limpiar.
      if (!(e instanceof AppError && e.code === "EMPLOYEE_INACTIVE")) throw e;
    });
    const [emp] = await tx.select({ fullName: employees.fullName, code: employees.employeeCode }).from(employees).where(eq(employees.id, day.employeeId));
    const events = await tx.select().from(attendanceEvents).where(eq(attendanceEvents.attendanceDayId, day.id));
    const lunches = await tx.select().from(lunchRecords).where(eq(lunchRecords.attendanceDayId, day.id));
    const breaks = await tx.select().from(breakRecords).where(eq(breakRecords.attendanceDayId, day.id));
    const ext = await tx.select().from(externalActivities).where(eq(externalActivities.attendanceDayId, day.id));
    const incs = await tx.select().from(incidents).where(eq(incidents.attendanceDayId, day.id));
    const corrs = await tx.select().from(correctionRequests).where(eq(correctionRequests.attendanceDayId, day.id));

    // Copia íntegra ANTES de borrar (las fechas se guardan en ISO).
    await audit(
      {
        actorUserId: input.actorUserId,
        action: "ATTENDANCE_DAY_DELETE",
        entity: "attendance_day",
        entityId: day.id,
        before: {
          employee: emp ? `${emp.fullName} (${emp.code})` : day.employeeId,
          day,
          events,
          lunches,
          breaks,
          externalActivity: ext[0] ?? null,
          incidents: incs,
          correctionRequests: corrs,
        },
        after: { deleted: true, reason, workDate: day.workDate, events: events.length },
        meta: input.meta,
      },
      tx,
    );

    // Orden de borrado respetando llaves foráneas.
    await tx.delete(lunchRecords).where(eq(lunchRecords.attendanceDayId, day.id));
    await tx.delete(breakRecords).where(eq(breakRecords.attendanceDayId, day.id));
    await tx.delete(correctionRequests).where(eq(correctionRequests.attendanceDayId, day.id));
    await tx.delete(incidents).where(eq(incidents.attendanceDayId, day.id));
    await tx.delete(externalActivities).where(eq(externalActivities.attendanceDayId, day.id));
    await tx.delete(attendanceEvents).where(eq(attendanceEvents.attendanceDayId, day.id));
    await tx.delete(attendanceDays).where(eq(attendanceDays.id, day.id));
    return { workDate: day.workDate, events: events.length, employee: emp?.fullName ?? null };
  });
}
