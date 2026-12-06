import { getTodayStatus } from "./engine";
import { availableActions } from "./calc";

/** Estado de la jornada del colaborador, serializable (para la página y la API). */
export async function todaySnapshot(employeeId: string, now = new Date()) {
  const t = await getTodayStatus(employeeId, now);
  const lunchTaken = t.events.some((e) => e.type === "LUNCH_START");
  const snap = {
    serverTime: now.toISOString(),
    today: t.today,
    state: t.state,
    actions: availableActions(t.state, lunchTaken),
    day: t.day,
    calc: t.calc,
    events: t.events.map((e) => ({ id: e.id, type: e.type, occurredAt: e.occurredAt, workMode: e.workMode, source: e.source })),
    schedule: t.schedule,
    lunchAllowedMinutes: t.lunchAllowedMinutes,
    lunchSource: t.lunchSource,
    allowedModes: t.allowedModes,
    activeBreak: t.activeBreak,
    external: t.external,
  };
  return JSON.parse(JSON.stringify(snap));
}
