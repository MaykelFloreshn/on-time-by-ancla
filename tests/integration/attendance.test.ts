/**
 * Pruebas obligatorias del motor de asistencia contra PostgreSQL real.
 * Horario general: L–V 8:00–17:00, tolerancia 10 min, almuerzo flexible 60 min.
 */
import { describe, expect, it, beforeAll } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { punch, applyCorrection, flagIncompleteDay } from "@/lib/attendance/engine";
import { computeDay } from "@/lib/attendance/calc";
import { assertEmployeeAccess, getScope } from "@/lib/scope";
import { authorizeLunchExcess } from "@/lib/requests";
import { runAutomations } from "@/lib/automation";
import { makeEmployee, at, dayOf, incidentsOf, setSettings } from "../support/factory";

const MON = "2026-11-30"; // lunes
const TUE = "2026-12-01";
const meta = { ip: "127.0.0.1", userAgent: "vitest" };

async function P(emp: { id: string }, userId: string, type: s.EventType, when: Date, extra: Partial<Parameters<typeof punch>[0]> = {}) {
  return punch({ employeeId: emp.id, actorUserId: userId, type, now: when, meta, ...extra });
}

describe("Motor de asistencia — escenarios obligatorios", () => {
  beforeAll(async () => {
    await setSettings({ presencialLocationPolicy: "INCIDENT" });
  });

  it("1. Colaborador que ingresa puntualmente (sin tardanza, jornada completa = 8 h)", async () => {
    const { emp, user } = await makeEmployee();
    const r = await P(emp, user.id, "CLOCK_IN", at(MON, "07:58"));
    expect(r.message).toBe("¡Listo! Tu entrada fue registrada correctamente");
    await P(emp, user.id, "LUNCH_START", at(MON, "12:00"));
    await P(emp, user.id, "LUNCH_END", at(MON, "13:00"));
    await P(emp, user.id, "CLOCK_OUT", at(MON, "17:00"));
    const d = await dayOf(emp.id, MON);
    expect(d.status).toBe("CLOSED");
    expect(d.lateMinutes).toBe(0);
    expect(d.lunchMinutes).toBe(60);
    expect(d.presenceMinutes).toBe(542);
    expect(d.workedMinutes).toBe(482); // presencia - almuerzo
    expect(d.expectedMinutes).toBe(480);
    expect(d.overtimeMinutes).toBe(2);
    expect((await incidentsOf(emp.id)).filter((i) => i.type === "LATE")).toHaveLength(0);
  });

  it("2. Colaborador que llega tarde (fuera de tolerancia genera incidencia; dentro de tolerancia no)", async () => {
    const a = await makeEmployee();
    await P(a.emp, a.user.id, "CLOCK_IN", at(MON, "08:25"));
    const d = await dayOf(a.emp.id, MON);
    expect(d.lateMinutes).toBe(25);
    const inc = (await incidentsOf(a.emp.id)).filter((i) => i.type === "LATE");
    expect(inc).toHaveLength(1);
    expect(inc[0].minutes).toBe(25);

    const b = await makeEmployee();
    await P(b.emp, b.user.id, "CLOCK_IN", at(MON, "08:09"));
    expect((await dayOf(b.emp.id, MON)).lateMinutes).toBe(0);
  });

  it("3. Colaborador que trabaja remoto (sin ubicación obligatoria)", async () => {
    const { emp, user } = await makeEmployee({ workMode: "REMOTO", allowedModes: ["REMOTO"] });
    await P(emp, user.id, "CLOCK_IN", at(MON, "08:00"), { workMode: "REMOTO" });
    const d = await dayOf(emp.id, MON);
    expect(d.workMode).toBe("REMOTO");
    const [ev] = await db.select().from(s.attendanceEvents).where(eq(s.attendanceEvents.attendanceDayId, d.id));
    expect(ev.geofenceResult).toBe("NOT_REQUIRED");
    expect(ev.ip).toBe("127.0.0.1");
    // No puede marcar presencial si no lo tiene autorizado
    const other = await makeEmployee({ workMode: "REMOTO", allowedModes: ["REMOTO"] });
    await expect(P(other.emp, other.user.id, "CLOCK_IN", at(MON, "08:00"), { workMode: "PRESENCIAL" })).rejects.toMatchObject({ code: "MODE_NOT_ALLOWED" });
  });

  it("4. Colaborador presencial: geocerca dentro / fuera / sin ubicación y política BLOCK", async () => {
    const [fence] = await db.insert(s.geofences).values({ name: "Oficina Ancla", latitude: 14.0723, longitude: -87.1921, radiusMeters: 150 }).returning();
    try {
      const inside = await makeEmployee({ consent: true });
      await P(inside.emp, inside.user.id, "CLOCK_IN", at(MON, "08:00"), { location: { latitude: 14.0725, longitude: -87.192, accuracy: 10 } });
      const [ev1] = await db.select().from(s.attendanceEvents).where(eq(s.attendanceEvents.employeeId, inside.emp.id));
      expect(ev1.geofenceResult).toBe("INSIDE");
      expect(ev1.latitude).toBeCloseTo(14.0725);

      const noLoc = await makeEmployee({ consent: true });
      const r = await P(noLoc.emp, noLoc.user.id, "CLOCK_IN", at(MON, "08:00"));
      expect(r.warnings.join(" ")).toMatch(/ubicación/);
      expect((await incidentsOf(noLoc.emp.id)).map((i) => i.type)).toContain("LOCATION_UNVERIFIED");

      const noConsent = await makeEmployee({ consent: false });
      await P(noConsent.emp, noConsent.user.id, "CLOCK_IN", at(MON, "08:00"), { location: { latitude: 14.0725, longitude: -87.192 } });
      const [ev3] = await db.select().from(s.attendanceEvents).where(eq(s.attendanceEvents.employeeId, noConsent.emp.id));
      expect(ev3.latitude).toBeNull(); // sin consentimiento no se guardan coordenadas

      await setSettings({ presencialLocationPolicy: "BLOCK" });
      const outside = await makeEmployee({ consent: true });
      await expect(P(outside.emp, outside.user.id, "CLOCK_IN", at(MON, "08:00"), { location: { latitude: 15.5, longitude: -88.0 } })).rejects.toMatchObject({ code: "LOCATION_REQUIRED" });
      expect(await dayOf(outside.emp.id, MON)).toBeUndefined(); // nada quedó registrado
    } finally {
      await setSettings({ presencialLocationPolicy: "INCIDENT" });
      await db.update(s.geofences).set({ active: false }).where(eq(s.geofences.id, fence.id));
    }
  });

  it("Sin geocercas configuradas no se exige ni se marca ubicación", async () => {
    await db.update(s.geofences).set({ active: false });
    const { emp, user } = await makeEmployee({ consent: true });
    await P(emp, user.id, "CLOCK_IN", at(MON, "08:00"));
    await P(emp, user.id, "CLOCK_OUT", at(MON, "17:00"));
    expect((await incidentsOf(emp.id)).filter((i) => i.type === "LOCATION_UNVERIFIED")).toHaveLength(0);
  });

  it("5. Colaborador que realiza una actividad externa (cliente/proyecto + descripción)", async () => {
    const { emp, user } = await makeEmployee({ workMode: "PRESENCIAL", allowedModes: ["PRESENCIAL", "EXTERNO"] });
    await expect(P(emp, user.id, "CLOCK_IN", at(MON, "08:00"), { workMode: "EXTERNO" })).rejects.toMatchObject({ code: "EXTERNAL_REQUIRED" });
    await P(emp, user.id, "CLOCK_IN", at(MON, "08:00"), {
      workMode: "EXTERNO",
      external: { activityType: "Producción audiovisual", client: "Cliente X", project: "Spot navideño", location: "San Pedro Sula", description: "Rodaje de comercial" },
    });
    const d = await dayOf(emp.id, MON);
    expect(d.workMode).toBe("EXTERNO");
    const [ext] = await db.select().from(s.externalActivities).where(eq(s.externalActivities.attendanceDayId, d.id));
    expect(ext.client).toBe("Cliente X");
    expect(ext.project).toBe("Spot navideño");
  });

  it("6. Almuerzo de 45 minutos: dentro del tiempo, quedan 15 min de referencia", async () => {
    const { emp, user } = await makeEmployee();
    await P(emp, user.id, "CLOCK_IN", at(MON, "08:00"));
    await P(emp, user.id, "LUNCH_START", at(MON, "11:45"));
    await P(emp, user.id, "LUNCH_END", at(MON, "12:30"));
    const d = await dayOf(emp.id, MON);
    const [l] = await db.select().from(s.lunchRecords).where(eq(s.lunchRecords.attendanceDayId, d.id));
    expect(l.usedMinutes).toBe(45);
    expect(l.excessMinutes).toBe(0);
    expect(l.status).toBe("WITHIN");
    const calc = computeDay([], { ...d }, at(MON, "13:00"));
    expect(d.lunchAllowedMinutes - l.usedMinutes!).toBe(15);
    expect(calc).toBeTruthy();
    expect((await incidentsOf(emp.id)).filter((i) => i.type === "LUNCH_EXCEEDED")).toHaveLength(0);
  });

  it("7. Almuerzo de 60 minutos: exactamente el permitido, sin incidencia", async () => {
    const { emp, user } = await makeEmployee();
    await P(emp, user.id, "CLOCK_IN", at(MON, "08:00"));
    await P(emp, user.id, "LUNCH_START", at(MON, "13:10"));
    await P(emp, user.id, "LUNCH_END", at(MON, "14:10"));
    const d = await dayOf(emp.id, MON);
    const [l] = await db.select().from(s.lunchRecords).where(eq(s.lunchRecords.attendanceDayId, d.id));
    expect(l.usedMinutes).toBe(60);
    expect(l.status).toBe("WITHIN");
    expect((await incidentsOf(emp.id)).filter((i) => i.type === "LUNCH_EXCEEDED")).toHaveLength(0);
  });

  it("8. Almuerzo de 70 minutos: exceso de 10 min → incidencia (sin sanción), luego autorización conserva el registro", async () => {
    const sup = await makeEmployee({ role: "SUPERVISOR" });
    const { emp, user } = await makeEmployee({ supervisorId: sup.emp.id });
    await P(emp, user.id, "CLOCK_IN", at(MON, "08:00"));
    const r1 = await P(emp, user.id, "LUNCH_START", at(MON, "12:30"));
    expect(r1.state).toBe("ON_LUNCH");
    const r2 = await P(emp, user.id, "LUNCH_END", at(MON, "13:40"));
    expect(r2.warnings.join(" ")).toMatch(/excediste 10 min/);
    const d = await dayOf(emp.id, MON);
    const [l] = await db.select().from(s.lunchRecords).where(eq(s.lunchRecords.attendanceDayId, d.id));
    expect(l.usedMinutes).toBe(70);
    expect(l.excessMinutes).toBe(10);
    expect(l.status).toBe("EXCEEDED");
    const inc = (await incidentsOf(emp.id)).find((i) => i.type === "LUNCH_EXCEEDED")!;
    expect(inc.minutes).toBe(10);
    expect(inc.status).toBe("OPEN");

    await authorizeLunchExcess(await sup.session(), l.id, "Reunión con cliente durante almuerzo", meta);
    const [l2] = await db.select().from(s.lunchRecords).where(eq(s.lunchRecords.id, l.id));
    expect(l2.status).toBe("AUTHORIZED");
    expect(l2.usedMinutes).toBe(70); // registro original intacto
    expect(l2.excessMinutes).toBe(10);
    const [inc2] = await db.select().from(s.incidents).where(eq(s.incidents.id, inc.id));
    expect(inc2.status).toBe("JUSTIFIED");
  });

  it("Ejemplo del documento: Colaborador B 12:30 → 1:35 p. m. = 65 min, exceso 5", async () => {
    const { emp, user } = await makeEmployee();
    await P(emp, user.id, "CLOCK_IN", at(MON, "08:00"));
    await P(emp, user.id, "LUNCH_START", at(MON, "12:30"));
    await P(emp, user.id, "LUNCH_END", at(MON, "13:35"));
    const [l] = await db.select().from(s.lunchRecords).innerJoin(s.attendanceDays, eq(s.attendanceDays.id, s.lunchRecords.attendanceDayId)).where(eq(s.attendanceDays.employeeId, emp.id));
    expect(l.lunch_records.usedMinutes).toBe(65);
    expect(l.lunch_records.excessMinutes).toBe(5);
  });

  it("Almuerzo flexible: duración individual / por departamento / excepción autorizada", async () => {
    const indiv = await makeEmployee({ lunchOverride: 45 });
    await P(indiv.emp, indiv.user.id, "CLOCK_IN", at(MON, "08:00"));
    expect((await dayOf(indiv.emp.id, MON)).lunchAllowedMinutes).toBe(45);

    await db.update(s.departments).set({ lunchMinutes: 30 }).where(eq(s.departments.name, "Marketing"));
    const dept = await makeEmployee({ department: "Marketing" });
    await P(dept.emp, dept.user.id, "CLOCK_IN", at(MON, "08:00"));
    expect((await dayOf(dept.emp.id, MON)).lunchAllowedMinutes).toBe(30);
    await db.update(s.departments).set({ lunchMinutes: null }).where(eq(s.departments.name, "Marketing"));

    const exc = await makeEmployee({ lunchOverride: 45 });
    await db.insert(s.lunchExceptions).values({ employeeId: exc.emp.id, startDate: MON, endDate: MON, minutes: 90, reason: "Cita médica al mediodía" });
    await P(exc.emp, exc.user.id, "CLOCK_IN", at(MON, "08:00"));
    expect((await dayOf(exc.emp.id, MON)).lunchAllowedMinutes).toBe(90);
  });

  it("9. Colaborador que olvida marcar regreso de almuerzo: alerta, jornada incompleta e incidencia; corrección la cierra", async () => {
    const hr = await makeEmployee({ role: "RRHH" });
    const { emp, user } = await makeEmployee();
    await P(emp, user.id, "CLOCK_IN", at(MON, "08:00"));
    await P(emp, user.id, "LUNCH_START", at(MON, "12:00"));
    // No puede cerrar la jornada durante el almuerzo
    await expect(P(emp, user.id, "CLOCK_OUT", at(MON, "17:00"))).rejects.toMatchObject({ code: "INVALID_TRANSITION" });

    // Automatización: alerta de almuerzo excedido (notificación al colaborador)
    await runAutomations(at(MON, "13:15"), { only: ["lunch"] });
    const notes = await db.select().from(s.notifications).where(and(eq(s.notifications.userId, user.id), eq(s.notifications.type, "LUNCH_EXCEEDED")));
    expect(notes.length).toBe(1);
    await runAutomations(at(MON, "13:30"), { only: ["lunch"] });
    expect((await db.select().from(s.notifications).where(and(eq(s.notifications.userId, user.id), eq(s.notifications.type, "LUNCH_EXCEEDED")))).length).toBe(1); // sin duplicados

    // Al día siguiente marca entrada: la jornada anterior queda INCOMPLETA (nunca se inventa una hora)
    const r = await P(emp, user.id, "CLOCK_IN", at(TUE, "08:00"));
    expect(r.warnings.join(" ")).toMatch(/sin cerrar/);
    const d = await dayOf(emp.id, MON);
    expect(d.status).toBe("INCOMPLETE");
    expect(d.clockOutAt).toBeNull();
    const inc = (await incidentsOf(emp.id)).find((i) => i.type === "MISSING_LUNCH_RETURN")!;
    expect(inc.status).toBe("OPEN");

    // RR. HH. corrige: agrega regreso de almuerzo y salida, con motivo
    const hrUser = await hr.session();
    await applyCorrection({ action: "ADD", type: "LUNCH_END", at: at(MON, "13:00"), dayId: d.id, actorUserId: hrUser.userId, reason: "Confirmado con supervisor", now: new Date(), meta });
    expect((await dayOf(emp.id, MON)).status).toBe("INCOMPLETE");
    await applyCorrection({ action: "ADD", type: "CLOCK_OUT", at: at(MON, "17:00"), dayId: d.id, actorUserId: hrUser.userId, reason: "Confirmado con supervisor", now: new Date(), meta });
    const d2 = await dayOf(emp.id, MON);
    expect(d2.status).toBe("CLOSED");
    expect(d2.workedMinutes).toBe(480);
    const [inc2] = await db.select().from(s.incidents).where(eq(s.incidents.id, inc.id));
    expect(inc2.status).toBe("RESOLVED");
    const corrected = await db.select().from(s.attendanceEvents).where(and(eq(s.attendanceEvents.attendanceDayId, d.id), eq(s.attendanceEvents.source, "ADMIN_CORRECTION")));
    expect(corrected).toHaveLength(2);
    expect(corrected.every((e) => e.createdById === hrUser.userId)).toBe(true);
  });

  it("9b. Cron marca como incompleta una jornada abierta demasiado tiempo", async () => {
    const { emp, user } = await makeEmployee();
    await P(emp, user.id, "CLOCK_IN", at(MON, "08:00"));
    await runAutomations(at(TUE, "01:00"), { only: ["flag"] });
    const d = await dayOf(emp.id, MON);
    expect(d.status).toBe("INCOMPLETE");
    expect((await incidentsOf(emp.id)).map((i) => i.type)).toContain("UNCLOSED_DAY");
  });

  it("10. Colaborador que intenta marcar dos entradas (secuencial y simultáneo)", async () => {
    const { emp, user } = await makeEmployee();
    await P(emp, user.id, "CLOCK_IN", at(MON, "08:00"));
    await expect(P(emp, user.id, "CLOCK_IN", at(MON, "08:01"))).rejects.toMatchObject({ code: "DUPLICATE_CLOCK_IN" });

    const b = await makeEmployee();
    const results = await Promise.allSettled(Array.from({ length: 6 }, () => P(b.emp, b.user.id, "CLOCK_IN", at(MON, "08:00"))));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const evs = await db.select().from(s.attendanceEvents).where(eq(s.attendanceEvents.employeeId, b.emp.id));
    expect(evs).toHaveLength(1);

    // Idempotencia: el mismo toque reenviado no duplica
    const c = await makeEmployee();
    const r1 = await P(c.emp, c.user.id, "CLOCK_IN", at(MON, "08:00"), { clientRequestId: "req-abc-" + c.emp.id });
    const r2 = await P(c.emp, c.user.id, "CLOCK_IN", at(MON, "08:00"), { clientRequestId: "req-abc-" + c.emp.id });
    expect(r2.duplicate).toBe(true);
    expect(r2.eventId).toBe(r1.eventId);
  });

  it("Secuencias inválidas son rechazadas por el servidor", async () => {
    const { emp, user } = await makeEmployee();
    await expect(P(emp, user.id, "CLOCK_OUT", at(MON, "17:00"))).rejects.toMatchObject({ code: "NO_ACTIVE_DAY" });
    await expect(P(emp, user.id, "LUNCH_START", at(MON, "12:00"))).rejects.toMatchObject({ code: "NO_ACTIVE_DAY" });
    await P(emp, user.id, "CLOCK_IN", at(MON, "08:00"));
    await expect(P(emp, user.id, "LUNCH_END", at(MON, "12:00"))).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
    await expect(P(emp, user.id, "BREAK_START", at(MON, "10:00"))).rejects.toMatchObject({ code: "BREAK_REASON_REQUIRED" });
    await P(emp, user.id, "BREAK_START", at(MON, "10:00"), { breakInfo: { breakType: "TRAMITE", reason: "Banco" } });
    await expect(P(emp, user.id, "LUNCH_START", at(MON, "10:05"))).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
    await P(emp, user.id, "BREAK_END", at(MON, "10:30"));
    await P(emp, user.id, "LUNCH_START", at(MON, "12:00"));
    await P(emp, user.id, "LUNCH_END", at(MON, "12:50"));
    await expect(P(emp, user.id, "LUNCH_START", at(MON, "15:00"))).rejects.toMatchObject({ code: "LUNCH_ALREADY_TAKEN" });
    await P(emp, user.id, "CLOCK_OUT", at(MON, "17:00"));
    await expect(P(emp, user.id, "CLOCK_OUT", at(MON, "17:05"))).rejects.toMatchObject({ code: "NO_ACTIVE_DAY" });
    const d = await dayOf(emp.id, MON);
    // presencia 540, almuerzo 50, salida personal (trámite) 30 → trabajado 460; sin horas extra
    expect(d.presenceMinutes).toBe(540);
    expect(d.lunchMinutes).toBe(50);
    expect(d.breakMinutes).toBe(30);
    expect(d.workedMinutes).toBe(460);
    expect(d.overtimeMinutes).toBe(0);
    const [br] = await db.select().from(s.breakRecords).where(eq(s.breakRecords.attendanceDayId, d.id));
    expect(br.authorizationStatus).toBe("PENDING");
    expect(br.usedMinutes).toBe(30);
  });

  it("Salida anticipada genera incidencia", async () => {
    const { emp, user } = await makeEmployee();
    await P(emp, user.id, "CLOCK_IN", at(MON, "08:00"));
    await P(emp, user.id, "CLOCK_OUT", at(MON, "15:30"));
    const d = await dayOf(emp.id, MON);
    expect(d.earlyLeaveMinutes).toBe(90);
    expect((await incidentsOf(emp.id)).map((i) => i.type)).toContain("EARLY_LEAVE");
  });

  it("12. Administrador corrige una incidencia de tardanza: el original se conserva anulado y la incidencia se resuelve", async () => {
    const hr = await makeEmployee({ role: "RRHH" });
    const { emp, user } = await makeEmployee();
    await P(emp, user.id, "CLOCK_IN", at(MON, "08:40"));
    const d = await dayOf(emp.id, MON);
    const [orig] = await db.select().from(s.attendanceEvents).where(eq(s.attendanceEvents.attendanceDayId, d.id));
    const inc = (await incidentsOf(emp.id)).find((i) => i.type === "LATE")!;
    expect(inc.minutes).toBe(40);

    const hrUser = await hr.session();
    await expect(applyCorrection({ action: "REPLACE", targetEventId: orig.id, at: at(MON, "08:05"), dayId: d.id, actorUserId: hrUser.userId, reason: "", now: new Date() })).rejects.toThrow(/motivo/);
    await applyCorrection({ action: "REPLACE", targetEventId: orig.id, at: at(MON, "08:05"), dayId: d.id, actorUserId: hrUser.userId, reason: "Falla del lector reportada por TI", now: new Date(), meta });

    const evs = await db.select().from(s.attendanceEvents).where(eq(s.attendanceEvents.attendanceDayId, d.id));
    expect(evs).toHaveLength(2);
    const voided = evs.find((e) => e.id === orig.id)!;
    expect(voided.voidedAt).not.toBeNull();
    expect(voided.voidedById).toBe(hrUser.userId);
    expect(voided.voidReason).toBe("Falla del lector reportada por TI");
    expect(voided.occurredAt.getTime()).toBe(at(MON, "08:40").getTime()); // hora original intacta
    const repl = evs.find((e) => e.id !== orig.id)!;
    expect(repl.correctsEventId).toBe(orig.id);
    expect((await dayOf(emp.id, MON)).lateMinutes).toBe(0);
    const [inc2] = await db.select().from(s.incidents).where(eq(s.incidents.id, inc.id));
    expect(inc2.status).toBe("RESOLVED");
    const logs = await db.select().from(s.auditLogs).where(and(eq(s.auditLogs.action, "ATTENDANCE_CORRECTION"), eq(s.auditLogs.entityId, d.id)));
    expect(logs).toHaveLength(1);
    expect(logs[0].actorUserId).toBe(hrUser.userId);
    expect(JSON.stringify(logs[0].before)).toContain(orig.id);

    // Una corrección que rompe la secuencia se rechaza y no deja rastros
    await expect(
      applyCorrection({ action: "ADD", type: "LUNCH_END", at: at(MON, "09:00"), dayId: d.id, actorUserId: hrUser.userId, reason: "Prueba inválida", now: new Date() }),
    ).rejects.toMatchObject({ code: "INVALID_SEQUENCE" });
    expect(await db.select().from(s.attendanceEvents).where(eq(s.attendanceEvents.attendanceDayId, d.id))).toHaveLength(2);
  });

  it("14. Alcance de datos: colaborador no accede a información ajena; supervisor solo a su equipo", async () => {
    const sup = await makeEmployee({ role: "SUPERVISOR" });
    const mine = await makeEmployee({ supervisorId: sup.emp.id });
    const sub = await makeEmployee({ supervisorId: mine.emp.id }); // indirecto
    const other = await makeEmployee();
    const colab = await mine.session();
    await expect(assertEmployeeAccess(colab, other.emp.id)).rejects.toMatchObject({ status: 403 });
    await expect(assertEmployeeAccess(colab, mine.emp.id)).resolves.toBeUndefined();
    const supU = await sup.session();
    const scope = await getScope(supU);
    expect(scope.all).toBe(false);
    if (!scope.all) {
      expect(scope.employeeIds).toContain(mine.emp.id);
      expect(scope.employeeIds).toContain(sub.emp.id);
      expect(scope.employeeIds).not.toContain(other.emp.id);
    }
    await expect(assertEmployeeAccess(supU, other.emp.id)).rejects.toMatchObject({ status: 403 });
    const hr = await (await makeEmployee({ role: "RRHH" })).session();
    expect((await getScope(hr)).all).toBe(true);
  });

  it("Integridad: la BD impide dos entradas vigentes en la misma jornada aunque se salte la API", async () => {
    const { emp, user } = await makeEmployee();
    await P(emp, user.id, "CLOCK_IN", at(MON, "08:00"));
    const d = await dayOf(emp.id, MON);
    await expect(
      db.insert(s.attendanceEvents).values({ attendanceDayId: d.id, employeeId: emp.id, type: "CLOCK_IN", occurredAt: at(MON, "08:05"), workMode: "PRESENCIAL" }),
    ).rejects.toThrow();
  });

  it("flagIncompleteDay no afecta jornadas ya cerradas", async () => {
    const { emp, user } = await makeEmployee();
    await P(emp, user.id, "CLOCK_IN", at(MON, "08:00"));
    await P(emp, user.id, "CLOCK_OUT", at(MON, "17:00"));
    const d = await dayOf(emp.id, MON);
    await db.transaction((tx) => flagIncompleteDay(tx, d, new Date()));
    expect((await dayOf(emp.id, MON)).status).toBe("CLOSED");
  });
});

describe("Eliminación de jornadas (Superadministrador)", () => {
  it("Elimina la jornada completa con motivo y deja copia íntegra en auditoría", async () => {
    const admin = await makeEmployee({ role: "SUPERADMIN" });
    const { emp, user } = await makeEmployee();
    await punch({ employeeId: emp.id, actorUserId: user.id, type: "CLOCK_IN", now: at("2026-11-30", "08:30") });
    await punch({ employeeId: emp.id, actorUserId: user.id, type: "LUNCH_START", now: at("2026-11-30", "12:00") });
    await punch({ employeeId: emp.id, actorUserId: user.id, type: "LUNCH_END", now: at("2026-11-30", "13:20") });
    await punch({ employeeId: emp.id, actorUserId: user.id, type: "CLOCK_OUT", now: at("2026-11-30", "17:00") });
    const d = await dayOf(emp.id, "2026-11-30");
    expect((await incidentsOf(emp.id)).length).toBeGreaterThan(0);

    const { deleteAttendanceDay } = await import("@/lib/attendance/engine");
    await expect(deleteAttendanceDay({ dayId: d.id, actorUserId: admin.user.id, reason: "corto" })).rejects.toThrow(/mínimo 10/);
    const r = await deleteAttendanceDay({ dayId: d.id, actorUserId: admin.user.id, reason: "Marcación de prueba durante la configuración" });
    expect(r.events).toBe(4);
    expect(await dayOf(emp.id, "2026-11-30")).toBeUndefined();
    expect(await db.select().from(s.attendanceEvents).where(eq(s.attendanceEvents.employeeId, emp.id))).toHaveLength(0);
    expect((await incidentsOf(emp.id)).filter((i) => i.attendanceDayId === d.id)).toHaveLength(0);
    const [log] = await db.select().from(s.auditLogs).where(and(eq(s.auditLogs.action, "ATTENDANCE_DAY_DELETE"), eq(s.auditLogs.entityId, d.id)));
    expect(log.actorUserId).toBe(admin.user.id);
    expect(JSON.stringify(log.after)).toContain("Marcación de prueba");
    expect((log.before as { events: unknown[] }).events).toHaveLength(4);
    // Puede volver a marcar ese día tras eliminar la prueba
    await punch({ employeeId: emp.id, actorUserId: user.id, type: "CLOCK_IN", now: at("2026-11-30", "08:00") });
    expect((await dayOf(emp.id, "2026-11-30")).lateMinutes).toBe(0);
  });

  it("Solo el Superadministrador tiene el permiso de eliminar", async () => {
    for (const role of ["GERENCIA", "RRHH", "SUPERVISOR", "COLABORADOR"] as const) {
      const u = await (await makeEmployee({ role })).session();
      expect(u.permissions.has("attendance.delete")).toBe(false);
    }
    expect((await (await makeEmployee({ role: "SUPERADMIN" })).session()).permissions.has("attendance.delete")).toBe(true);
  });
});
