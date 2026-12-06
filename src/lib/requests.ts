/** Solicitudes, flujo de aprobación configurable, correcciones y revisiones. */
import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";
import { db, type Tx } from "@/db";
import {
  approvals,
  attendanceDays,
  attendanceEvents,
  breakRecords,
  correctionRequests,
  employees,
  incidents,
  leaveRequests,
  leaveTypes,
  lunchRecords,
  roles,
  users,
  type ApprovalLevel,
  type EventType,
} from "@/db/schema";
import type { SessionUser } from "./auth";
import { badRequest, conflict, forbidden, notFound } from "./errors";
import { audit } from "./audit";
import type { RequestMeta } from "./request-meta";
import { notify } from "./notifications";
import { getScope, inScope } from "./scope";
import { applyCorrection } from "./attendance/engine";
import { fmtDateTime } from "./time";

export const LEVEL_LABEL: Record<ApprovalLevel, string> = { SUPERVISOR: "Supervisor", HR: "Recursos Humanos", MANAGEMENT: "Gerencia" };
const LEVEL_ROLES: Record<ApprovalLevel, string[]> = { SUPERVISOR: [], HR: ["RRHH"], MANAGEMENT: ["GERENCIA"] };

async function usersWithRoles(tx: Tx, keys: string[]) {
  if (!keys.length) return [];
  const r = await tx.select({ id: users.id }).from(users).innerJoin(roles, eq(roles.id, users.roleId)).where(and(inArray(roles.key, keys), eq(users.status, "ACTIVE")));
  return r.map((x) => x.id);
}

async function approversFor(tx: Tx, level: ApprovalLevel, employeeId: string): Promise<string[]> {
  if (level === "SUPERVISOR") {
    const [e] = await tx.select({ sup: employees.supervisorId }).from(employees).where(eq(employees.id, employeeId));
    if (!e?.sup) return [];
    const [s] = await tx.select({ userId: employees.userId }).from(employees).where(eq(employees.id, e.sup));
    return s ? [s.userId] : [];
  }
  return usersWithRoles(tx, LEVEL_ROLES[level]);
}

export async function createLeaveRequest(
  u: SessionUser,
  input: { leaveTypeId: string; startDate: string; endDate: string; startTime?: string | null; endTime?: string | null; reason: string; description?: string | null; attachmentFileId?: string | null },
  meta: RequestMeta,
) {
  if (!u.employee) throw forbidden("Tu usuario no tiene perfil de colaborador");
  const employeeId = u.employee.id;
  return db.transaction(async (tx) => {
    const [lt] = await tx.select().from(leaveTypes).where(and(eq(leaveTypes.id, input.leaveTypeId), eq(leaveTypes.active, true)));
    if (!lt) throw badRequest("Tipo de solicitud no válido");
    if (input.endDate < input.startDate) throw badRequest("La fecha final no puede ser anterior a la inicial");
    if (lt.requiresTime && (!input.startTime || !input.endTime)) throw badRequest("Este tipo de solicitud requiere hora de inicio y fin");
    if (lt.requiresAttachment && !input.attachmentFileId) throw badRequest("Este tipo de solicitud requiere un documento adjunto");
    const overlap = await tx
      .select({ id: leaveRequests.id })
      .from(leaveRequests)
      .where(
        and(
          eq(leaveRequests.employeeId, employeeId),
          eq(leaveRequests.leaveTypeId, lt.id),
          inArray(leaveRequests.status, ["PENDING", "APPROVED"]),
          lte(leaveRequests.startDate, input.endDate),
          gte(leaveRequests.endDate, input.startDate),
        ),
      );
    if (overlap.length && !lt.requiresTime) throw conflict("Ya tienes una solicitud de este tipo para esas fechas");

    const [req] = await tx
      .insert(leaveRequests)
      .values({
        employeeId,
        leaveTypeId: lt.id,
        startDate: input.startDate,
        endDate: input.endDate,
        startTime: input.startTime || null,
        endTime: input.endTime || null,
        reason: input.reason.trim(),
        description: input.description?.trim() || null,
        attachmentFileId: input.attachmentFileId || null,
      })
      .returning();

    // Pasos: el nivel de supervisor se omite si el colaborador no tiene supervisor.
    const levels = lt.approvalLevels.length ? lt.approvalLevels : (["HR"] as ApprovalLevel[]);
    let order = 1;
    for (const level of levels) {
      const skip = level === "SUPERVISOR" && (await approversFor(tx, "SUPERVISOR", employeeId)).length === 0;
      await tx.insert(approvals).values({ requestId: req.id, stepOrder: order++, level, decision: skip ? "SKIPPED" : "PENDING", comment: skip ? "Sin supervisor asignado" : null });
    }
    await advance(tx, req.id);
    await audit({ actorUserId: u.userId, action: "REQUEST_CREATE", entity: "leave_request", entityId: req.id, after: { ...input, type: lt.code }, meta }, tx);
    return req.id;
  });
}

/** Determina el siguiente paso pendiente, notifica, o cierra la solicitud. */
async function advance(tx: Tx, requestId: string) {
  const steps = await tx.select().from(approvals).where(eq(approvals.requestId, requestId)).orderBy(asc(approvals.stepOrder));
  const [req] = await tx.select().from(leaveRequests).where(eq(leaveRequests.id, requestId));
  const [emp] = await tx.select().from(employees).where(eq(employees.id, req.employeeId));
  const [lt] = await tx.select().from(leaveTypes).where(eq(leaveTypes.id, req.leaveTypeId));
  const next = steps.find((s) => s.decision === "PENDING");
  if (!next) {
    await tx.update(leaveRequests).set({ status: "APPROVED" }).where(eq(leaveRequests.id, requestId));
    if (lt.justifiesAbsence) {
      await tx
        .update(incidents)
        .set({ status: "JUSTIFIED", resolvedAt: new Date(), resolution: `Justificada por solicitud aprobada: ${lt.name}` })
        .where(and(eq(incidents.employeeId, req.employeeId), eq(incidents.type, "ABSENCE"), eq(incidents.status, "OPEN"), gte(incidents.workDate, req.startDate), lte(incidents.workDate, req.endDate)));
    }
    await notify(tx, {
      type: "REQUEST_APPROVED",
      employeeId: req.employeeId,
      forceEmployee: true,
      title: "Solicitud aprobada",
      body: `Tu solicitud de ${lt.name} (${req.startDate}${req.endDate !== req.startDate ? ` a ${req.endDate}` : ""}) fue aprobada.`,
      link: "/solicitudes",
      dedupeBase: `REQOK:${requestId}`,
    });
    return;
  }
  const approvers = await approversFor(tx, next.level, req.employeeId);
  await notify(tx, {
    type: "REQUEST_PENDING",
    title: "Solicitud pendiente de aprobación",
    body: `${emp.fullName} solicitó ${lt.name} (${req.startDate}${req.endDate !== req.startDate ? ` a ${req.endDate}` : ""}). Nivel: ${LEVEL_LABEL[next.level]}.`,
    link: "/admin/solicitudes",
    extraUserIds: approvers.filter((id) => id !== emp.userId),
    dedupeBase: `REQ:${requestId}:${next.stepOrder}`,
  });
}

/** ¿Puede este usuario decidir este paso? Se valida en servidor. */
export async function canDecideStep(u: SessionUser, level: ApprovalLevel, employeeId: string): Promise<boolean> {
  if (!u.permissions.has("requests.approve")) return false;
  if (u.employee?.id === employeeId) return false; // nadie aprueba sus propias solicitudes
  if (u.role.key === "SUPERADMIN") return true;
  if (level === "SUPERVISOR") {
    const scope = await getScope(u);
    return !scope.all ? inScope(scope, employeeId) : await isSupervisorChain(u, employeeId);
  }
  if (level === "HR") return u.role.key === "RRHH";
  if (level === "MANAGEMENT") return u.role.key === "GERENCIA";
  return false;
}

async function isSupervisorChain(u: SessionUser, employeeId: string) {
  if (!u.employee) return false;
  let current: string | null = employeeId;
  for (let i = 0; i < 10 && current; i++) {
    const rows: { sup: string | null }[] = await db.select({ sup: employees.supervisorId }).from(employees).where(eq(employees.id, current));
    const sup: string | null = rows[0]?.sup ?? null;
    if (sup === u.employee.id) return true;
    current = sup;
  }
  return false;
}

export async function decideRequest(u: SessionUser, requestId: string, decision: "APPROVED" | "REJECTED", comment: string | null, meta: RequestMeta) {
  return db.transaction(async (tx) => {
    const [req] = await tx.select().from(leaveRequests).where(eq(leaveRequests.id, requestId)).for("update");
    if (!req) throw notFound("Solicitud no encontrada");
    if (req.status !== "PENDING") throw conflict("La solicitud ya no está pendiente");
    const steps = await tx.select().from(approvals).where(eq(approvals.requestId, requestId)).orderBy(asc(approvals.stepOrder));
    const step = steps.find((s) => s.decision === "PENDING");
    if (!step) throw conflict("La solicitud no tiene pasos pendientes");
    if (!(await canDecideStep(u, step.level, req.employeeId))) throw forbidden(`Esta solicitud requiere aprobación de ${LEVEL_LABEL[step.level]}`);
    if (decision === "REJECTED" && !comment?.trim()) throw badRequest("Indica el motivo del rechazo");
    await tx.update(approvals).set({ decision, decidedById: u.userId, decidedAt: new Date(), comment: comment?.trim() || null }).where(eq(approvals.id, step.id));
    if (decision === "REJECTED") {
      await tx.update(leaveRequests).set({ status: "REJECTED" }).where(eq(leaveRequests.id, requestId));
      const [lt] = await tx.select().from(leaveTypes).where(eq(leaveTypes.id, req.leaveTypeId));
      await notify(tx, {
        type: "REQUEST_REJECTED",
        employeeId: req.employeeId,
        forceEmployee: true,
        title: "Solicitud rechazada",
        body: `Tu solicitud de ${lt.name} (${req.startDate}) fue rechazada. Motivo: ${comment?.trim()}`,
        link: "/solicitudes",
        dedupeBase: `REQNO:${requestId}`,
      });
    } else {
      await advance(tx, requestId);
    }
    await audit({ actorUserId: u.userId, action: decision === "APPROVED" ? "REQUEST_APPROVE" : "REQUEST_REJECT", entity: "leave_request", entityId: requestId, after: { level: step.level, comment }, meta }, tx);
  });
}

export async function cancelRequest(u: SessionUser, requestId: string, meta: RequestMeta) {
  await db.transaction(async (tx) => {
    const [req] = await tx.select().from(leaveRequests).where(eq(leaveRequests.id, requestId)).for("update");
    if (!req) throw notFound("Solicitud no encontrada");
    if (req.employeeId !== u.employee?.id) throw forbidden();
    if (req.status !== "PENDING") throw conflict("Solo puedes cancelar solicitudes pendientes");
    await tx.update(leaveRequests).set({ status: "CANCELLED" }).where(eq(leaveRequests.id, requestId));
    await audit({ actorUserId: u.userId, action: "REQUEST_CANCEL", entity: "leave_request", entityId: requestId, meta }, tx);
  });
}

// ───────────── Correcciones solicitadas por el colaborador ─────────────

export async function createCorrectionRequest(
  u: SessionUser,
  input: { attendanceDayId: string; eventType: EventType; targetEventId?: string | null; requestedAt: Date; reason: string },
  meta: RequestMeta,
) {
  if (!u.employee) throw forbidden();
  const employeeId = u.employee.id;
  return db.transaction(async (tx) => {
    const [day] = await tx.select().from(attendanceDays).where(eq(attendanceDays.id, input.attendanceDayId));
    if (!day || day.employeeId !== employeeId) throw notFound("Jornada no encontrada");
    if (input.targetEventId) {
      const [ev] = await tx.select().from(attendanceEvents).where(eq(attendanceEvents.id, input.targetEventId));
      if (!ev || ev.attendanceDayId !== day.id || ev.voidedAt) throw badRequest("El movimiento a corregir no es válido");
      if (ev.type !== input.eventType) throw badRequest("El tipo de movimiento no coincide");
    }
    if (input.requestedAt > new Date()) throw badRequest("No puedes proponer una hora futura");
    const [cr] = await tx
      .insert(correctionRequests)
      .values({ employeeId, attendanceDayId: day.id, eventType: input.eventType, targetEventId: input.targetEventId ?? null, requestedAt: input.requestedAt, reason: input.reason.trim(), requestedById: u.userId })
      .returning();
    const hr = await usersWithRoles(tx, ["RRHH"]);
    await notify(tx, {
      type: "REQUEST_PENDING",
      title: "Solicitud de corrección de marcación",
      body: `${u.employee!.fullName} solicita corregir ${input.eventType} del ${day.workDate} a ${fmtDateTime(input.requestedAt)}.`,
      link: "/admin/solicitudes?tab=correcciones",
      extraUserIds: hr,
      dedupeBase: `CORR:${cr.id}`,
    });
    await audit({ actorUserId: u.userId, action: "CORRECTION_REQUEST", entity: "correction_request", entityId: cr.id, after: input, meta }, tx);
    return cr.id;
  });
}

export async function reviewCorrection(u: SessionUser, id: string, decision: "APPROVED" | "REJECTED", note: string | null, meta: RequestMeta) {
  if (!u.permissions.has("attendance.correct")) throw forbidden();
  return db.transaction(async (tx) => {
    const [cr] = await tx.select().from(correctionRequests).where(eq(correctionRequests.id, id)).for("update");
    if (!cr) throw notFound();
    if (cr.status !== "PENDING") throw conflict("La corrección ya fue revisada");
    if (cr.employeeId === u.employee?.id) throw forbidden("No puedes aprobar tus propias correcciones");
    let appliedEventId: string | null = null;
    if (decision === "APPROVED") {
      const reason = `Solicitud del colaborador: ${cr.reason}${note ? ` — Revisión: ${note}` : ""}`;
      const r = cr.targetEventId
        ? await applyCorrection({ action: "REPLACE", targetEventId: cr.targetEventId, at: cr.requestedAt, dayId: cr.attendanceDayId, actorUserId: u.userId, reason, now: new Date(), meta }, tx)
        : await applyCorrection({ action: "ADD", type: cr.eventType, at: cr.requestedAt, dayId: cr.attendanceDayId, actorUserId: u.userId, reason, now: new Date(), meta }, tx);
      appliedEventId = r.newEventId;
    } else if (!note?.trim()) {
      throw badRequest("Indica el motivo del rechazo");
    }
    await tx.update(correctionRequests).set({ status: decision, reviewedById: u.userId, reviewedAt: new Date(), reviewNote: note?.trim() || null, appliedEventId }).where(eq(correctionRequests.id, id));
    await notify(tx, {
      type: decision === "APPROVED" ? "REQUEST_APPROVED" : "REQUEST_REJECTED",
      employeeId: cr.employeeId,
      forceEmployee: true,
      title: decision === "APPROVED" ? "Corrección aprobada" : "Corrección rechazada",
      body: decision === "APPROVED" ? "Tu solicitud de corrección de marcación fue aprobada y aplicada." : `Tu solicitud de corrección fue rechazada. ${note ?? ""}`,
      link: "/historial",
      dedupeBase: `CORRDEC:${id}`,
    });
    await audit({ actorUserId: u.userId, action: decision === "APPROVED" ? "CORRECTION_APPROVE" : "CORRECTION_REJECT", entity: "correction_request", entityId: id, after: { note, appliedEventId }, meta }, tx);
  });
}

// ───────────── Revisión de salidas temporales y excesos de almuerzo ─────────────

async function assertTeamAccess(u: SessionUser, employeeId: string) {
  if (u.employee?.id === employeeId) throw forbidden("No puedes revisar tus propios registros");
  const scope = await getScope(u);
  if (!inScope(scope, employeeId)) throw forbidden("Este colaborador no pertenece a tu equipo");
}

export async function reviewBreak(u: SessionUser, breakId: string, decision: "APPROVED" | "REJECTED", note: string | null, meta: RequestMeta) {
  if (!u.permissions.has("breaks.review")) throw forbidden();
  await db.transaction(async (tx) => {
    const [b] = await tx
      .select({ br: breakRecords, employeeId: attendanceDays.employeeId })
      .from(breakRecords)
      .innerJoin(attendanceDays, eq(attendanceDays.id, breakRecords.attendanceDayId))
      .where(eq(breakRecords.id, breakId));
    if (!b) throw notFound();
    await assertTeamAccess(u, b.employeeId);
    if (b.br.authorizationStatus !== "PENDING") throw conflict("Esta salida ya fue revisada");
    await tx.update(breakRecords).set({ authorizationStatus: decision, reviewedById: u.userId, reviewedAt: new Date(), reviewNote: note?.trim() || null }).where(eq(breakRecords.id, breakId));
    if (decision === "REJECTED") {
      const [day] = await tx.select().from(attendanceDays).where(eq(attendanceDays.id, b.br.attendanceDayId));
      await tx
        .insert(incidents)
        .values({
          employeeId: b.employeeId,
          attendanceDayId: day.id,
          workDate: day.workDate,
          type: "BREAK_UNAUTHORIZED",
          minutes: b.br.usedMinutes,
          description: `Salida temporal no autorizada: ${b.br.reason}. ${note ?? ""}`.trim(),
          dedupeKey: `BRKNO:${breakId}`,
        })
        .onConflictDoNothing();
    }
    await audit({ actorUserId: u.userId, action: decision === "APPROVED" ? "BREAK_APPROVE" : "BREAK_REJECT", entity: "break_record", entityId: breakId, after: { note }, meta }, tx);
  });
}

export async function authorizeLunchExcess(u: SessionUser, lunchId: string, note: string, meta: RequestMeta) {
  if (!u.permissions.has("lunch.authorize")) throw forbidden();
  if (!note?.trim()) throw badRequest("Indica el motivo de la autorización");
  await db.transaction(async (tx) => {
    const [l] = await tx
      .select({ lr: lunchRecords, employeeId: attendanceDays.employeeId })
      .from(lunchRecords)
      .innerJoin(attendanceDays, eq(attendanceDays.id, lunchRecords.attendanceDayId))
      .where(eq(lunchRecords.id, lunchId));
    if (!l) throw notFound();
    await assertTeamAccess(u, l.employeeId);
    if (l.lr.status !== "EXCEEDED") throw conflict("Solo se pueden autorizar almuerzos excedidos");
    // El registro original (horas, minutos usados y exceso) se conserva; solo se marca la autorización.
    await tx.update(lunchRecords).set({ status: "AUTHORIZED", authorizedById: u.userId, authorizedAt: new Date(), authorizationNote: note.trim() }).where(eq(lunchRecords.id, lunchId));
    await tx
      .update(incidents)
      .set({ status: "JUSTIFIED", resolvedById: u.userId, resolvedAt: new Date(), resolution: `Exceso autorizado: ${note.trim()}` })
      .where(and(eq(incidents.dedupeKey, `LUNCH:${l.lr.startEventId}`), eq(incidents.status, "OPEN")));
    await audit({ actorUserId: u.userId, action: "LUNCH_AUTHORIZE", entity: "lunch_record", entityId: lunchId, after: { note, excessMinutes: l.lr.excessMinutes }, meta }, tx);
  });
}
