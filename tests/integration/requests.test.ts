import { describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { createLeaveRequest, decideRequest, cancelRequest, createCorrectionRequest, reviewCorrection, reviewBreak } from "@/lib/requests";
import { punch } from "@/lib/attendance/engine";
import { runAutomations } from "@/lib/automation";
import { makeEmployee, at, dayOf, incidentsOf } from "../support/factory";

const meta = { ip: "127.0.0.1", userAgent: "vitest" };
const typeId = async (code: string) => (await db.select().from(s.leaveTypes).where(eq(s.leaveTypes.code, code)))[0].id;

describe("Solicitudes y aprobaciones", () => {
  it("11 + 13. Colaborador solicita permiso; supervisor y RR. HH. aprueban en orden; terceros no pueden", async () => {
    const sup = await makeEmployee({ role: "SUPERVISOR" });
    const hr = await makeEmployee({ role: "RRHH" });
    const col = await makeEmployee({ supervisorId: sup.emp.id });
    const stranger = await makeEmployee({ role: "SUPERVISOR" });

    const reqId = await createLeaveRequest(
      await col.session(),
      { leaveTypeId: await typeId("CITA_MEDICA"), startDate: "2026-12-10", endDate: "2026-12-10", startTime: "09:00", endTime: "11:00", reason: "Control médico" },
      meta,
    );
    const steps = await db.select().from(s.approvals).where(eq(s.approvals.requestId, reqId));
    expect(steps.map((x) => [x.level, x.decision])).toEqual([
      ["SUPERVISOR", "PENDING"],
      ["HR", "PENDING"],
    ]);
    // El supervisor recibe la notificación
    const n = await db.select().from(s.notifications).where(and(eq(s.notifications.userId, sup.user.id), eq(s.notifications.type, "REQUEST_PENDING")));
    expect(n).toHaveLength(1);

    // RR. HH. no puede saltarse el paso del supervisor; un supervisor ajeno tampoco; nadie aprueba lo propio
    await expect(decideRequest(await hr.session(), reqId, "APPROVED", null, meta)).rejects.toMatchObject({ status: 403 });
    await expect(decideRequest(await stranger.session(), reqId, "APPROVED", null, meta)).rejects.toMatchObject({ status: 403 });
    await expect(decideRequest(await col.session(), reqId, "APPROVED", null, meta)).rejects.toMatchObject({ status: 403 });

    await decideRequest(await sup.session(), reqId, "APPROVED", "OK", meta);
    let [req] = await db.select().from(s.leaveRequests).where(eq(s.leaveRequests.id, reqId));
    expect(req.status).toBe("PENDING");
    await decideRequest(await hr.session(), reqId, "APPROVED", null, meta);
    [req] = await db.select().from(s.leaveRequests).where(eq(s.leaveRequests.id, reqId));
    expect(req.status).toBe("APPROVED");
    const ok = await db.select().from(s.notifications).where(and(eq(s.notifications.userId, col.user.id), eq(s.notifications.type, "REQUEST_APPROVED")));
    expect(ok).toHaveLength(1);
    await expect(decideRequest(await hr.session(), reqId, "APPROVED", null, meta)).rejects.toMatchObject({ status: 409 });
  });

  it("No todas las solicitudes requieren todos los niveles; sin supervisor se omite ese paso", async () => {
    const hr = await makeEmployee({ role: "RRHH" });
    const col = await makeEmployee(); // sin supervisor
    const id = await createLeaveRequest(await col.session(), { leaveTypeId: await typeId("AUSENCIA_JUSTIFICADA"), startDate: "2026-12-11", endDate: "2026-12-11", reason: "Trámite legal" }, meta);
    const steps = await db.select().from(s.approvals).where(eq(s.approvals.requestId, id));
    expect(steps).toHaveLength(1);
    expect(steps[0].level).toBe("HR");
    // rechazo requiere motivo
    await expect(decideRequest(await hr.session(), id, "REJECTED", "", meta)).rejects.toMatchObject({ status: 400 });
    await decideRequest(await hr.session(), id, "REJECTED", "Falta documentación", meta);
    const [r] = await db.select().from(s.leaveRequests).where(eq(s.leaveRequests.id, id));
    expect(r.status).toBe("REJECTED");
  });

  it("Vacaciones aprobadas justifican la ausencia; trabajo remoto extraordinario habilita la modalidad", async () => {
    const hr = await makeEmployee({ role: "RRHH" });
    const ger = await makeEmployee({ role: "GERENCIA" });
    const sup = await makeEmployee({ role: "SUPERVISOR" });
    const col = await makeEmployee({ supervisorId: sup.emp.id });
    // Ausencia detectada por el cron para el martes 1/12 (creado antes)
    await db.update(s.employees).set({ createdAt: new Date("2026-11-01T00:00:00Z") }).where(eq(s.employees.id, col.emp.id));
    await db.delete(s.automationRuns);
    await runAutomations(at("2026-12-02", "07:00"), { only: ["absence"] });
    const abs = (await incidentsOf(col.emp.id)).find((i) => i.type === "ABSENCE" && i.workDate === "2026-12-01");
    expect(abs?.status).toBe("OPEN");

    const id = await createLeaveRequest(await col.session(), { leaveTypeId: await typeId("VACACIONES"), startDate: "2026-12-01", endDate: "2026-12-01", reason: "Vacaciones" }, meta);
    await decideRequest(await sup.session(), id, "APPROVED", null, meta);
    await decideRequest(await hr.session(), id, "APPROVED", null, meta);
    await decideRequest(await ger.session(), id, "APPROVED", null, meta);
    const [abs2] = await db.select().from(s.incidents).where(eq(s.incidents.id, abs!.id));
    expect(abs2.status).toBe("JUSTIFIED");

    const rid = await createLeaveRequest(await col.session(), { leaveTypeId: await typeId("REMOTO_EXTRA"), startDate: "2026-12-03", endDate: "2026-12-03", reason: "Mantenimiento de oficina" }, meta);
    await expect(punch({ employeeId: col.emp.id, actorUserId: col.user.id, type: "CLOCK_IN", now: at("2026-12-03", "08:00"), workMode: "REMOTO" })).rejects.toMatchObject({ code: "MODE_NOT_ALLOWED" });
    await decideRequest(await sup.session(), rid, "APPROVED", null, meta);
    await punch({ employeeId: col.emp.id, actorUserId: col.user.id, type: "CLOCK_IN", now: at("2026-12-03", "08:00"), workMode: "REMOTO" });
    expect((await dayOf(col.emp.id, "2026-12-03")).workMode).toBe("REMOTO");
  });

  it("Cancelar solo solicitudes propias y pendientes", async () => {
    const a = await makeEmployee();
    const b = await makeEmployee();
    const id = await createLeaveRequest(await a.session(), { leaveTypeId: await typeId("DIA_COMPENSATORIO"), startDate: "2026-12-14", endDate: "2026-12-14", reason: "Compensación" }, meta);
    await expect(cancelRequest(await b.session(), id, meta)).rejects.toMatchObject({ status: 403 });
    await cancelRequest(await a.session(), id, meta);
    await expect(cancelRequest(await a.session(), id, meta)).rejects.toMatchObject({ status: 409 });
  });

  it("Corrección solicitada por el colaborador y aprobada por RR. HH.; salida temporal revisada por supervisor", async () => {
    const hr = await makeEmployee({ role: "RRHH" });
    const sup = await makeEmployee({ role: "SUPERVISOR" });
    const col = await makeEmployee({ supervisorId: sup.emp.id });
    const D = "2026-11-30";
    await punch({ employeeId: col.emp.id, actorUserId: col.user.id, type: "CLOCK_IN", now: at(D, "08:00") });
    const br = await punch({ employeeId: col.emp.id, actorUserId: col.user.id, type: "BREAK_START", now: at(D, "10:00"), breakInfo: { breakType: "PERSONAL", reason: "Farmacia" } });
    await punch({ employeeId: col.emp.id, actorUserId: col.user.id, type: "BREAK_END", now: at(D, "10:20") });
    await punch({ employeeId: col.emp.id, actorUserId: col.user.id, type: "CLOCK_OUT", now: at(D, "16:00") });
    const day = await dayOf(col.emp.id, D);
    const [out] = await db.select().from(s.attendanceEvents).where(and(eq(s.attendanceEvents.attendanceDayId, day.id), eq(s.attendanceEvents.type, "CLOCK_OUT")));

    const cid = await createCorrectionRequest(await col.session(), { attendanceDayId: day.id, eventType: "CLOCK_OUT", targetEventId: out.id, requestedAt: at(D, "17:00"), reason: "Marqué antes de terminar por error" }, meta);
    // Otro colaborador no puede pedir correcciones sobre jornadas ajenas
    const other = await makeEmployee();
    await expect(createCorrectionRequest(await other.session(), { attendanceDayId: day.id, eventType: "CLOCK_OUT", requestedAt: at(D, "17:00"), reason: "x" }, meta)).rejects.toMatchObject({ status: 404 });
    // Un supervisor sin permiso de corrección no puede aprobar
    await expect(reviewCorrection(await sup.session(), cid, "APPROVED", null, meta)).rejects.toMatchObject({ status: 403 });
    await reviewCorrection(await hr.session(), cid, "APPROVED", "Validado", meta);
    const d2 = await dayOf(col.emp.id, D);
    expect(d2.clockOutAt?.getTime()).toBe(at(D, "17:00").getTime());
    expect(d2.earlyLeaveMinutes).toBe(0);

    const [b] = await db.select().from(s.breakRecords).where(eq(s.breakRecords.startEventId, br.eventId));
    expect(b.authorizationStatus).toBe("PENDING");
    await expect(reviewBreak(await (await makeEmployee({ role: "SUPERVISOR" })).session(), b.id, "APPROVED", null, meta)).rejects.toMatchObject({ status: 403 });
    await reviewBreak(await sup.session(), b.id, "REJECTED", "No avisó", meta);
    expect((await incidentsOf(col.emp.id)).map((i) => i.type)).toContain("BREAK_UNAUTHORIZED");
  });
});
