/**
 * Cálculo puro (sin BD) del estado y los tiempos de una jornada a partir de sus eventos vigentes.
 * Es la única fuente de verdad: los totales guardados en attendance_days se derivan de aquí.
 */
import type { EventType } from "@/db/schema";

export type JourneyState = "NOT_STARTED" | "WORKING" | "ON_LUNCH" | "ON_BREAK" | "CLOSED";

export const TRANSITIONS: Record<JourneyState, Partial<Record<EventType, JourneyState>>> = {
  NOT_STARTED: { CLOCK_IN: "WORKING" },
  WORKING: { LUNCH_START: "ON_LUNCH", BREAK_START: "ON_BREAK", CLOCK_OUT: "CLOSED" },
  ON_LUNCH: { LUNCH_END: "WORKING" },
  ON_BREAK: { BREAK_END: "WORKING" },
  CLOSED: {},
};

export const EVENT_LABEL: Record<EventType, string> = {
  CLOCK_IN: "Entrada",
  LUNCH_START: "Inicio de almuerzo",
  LUNCH_END: "Regreso de almuerzo",
  BREAK_START: "Salida temporal",
  BREAK_END: "Regreso de salida temporal",
  CLOCK_OUT: "Salida",
};

export const STATE_LABEL: Record<JourneyState | "INCOMPLETE", string> = {
  NOT_STARTED: "Sin iniciar",
  WORKING: "Jornada activa",
  ON_LUNCH: "En almuerzo",
  ON_BREAK: "Salida temporal",
  CLOSED: "Jornada finalizada",
  INCOMPLETE: "Jornada incompleta",
};

/** Mensajes claros cuando una acción no es válida en el estado actual. */
export function invalidTransitionMessage(state: JourneyState, type: EventType): string {
  if (type === "CLOCK_IN") return state === "CLOSED" ? "Ya completaste tu jornada de hoy." : "Ya registraste tu entrada. No se permiten entradas duplicadas.";
  if (state === "NOT_STARTED") return "Primero debes marcar tu entrada.";
  if (state === "CLOSED") return "Tu jornada ya fue finalizada.";
  if (type === "LUNCH_END") return "No existe un almuerzo iniciado.";
  if (type === "BREAK_END") return "No existe una salida temporal activa.";
  if (state === "ON_LUNCH") return "Estás en almuerzo. Registra primero tu regreso de almuerzo.";
  if (state === "ON_BREAK") return "Tienes una salida temporal activa. Registra primero tu regreso.";
  return "Movimiento no válido para el estado actual de la jornada.";
}

export type CalcEvent = { id: string; type: EventType; occurredAt: Date };
export type BreakMeta = { countsAsWork: boolean };

export type DayContext = {
  scheduledStart: Date | null;
  scheduledEnd: Date | null;
  toleranceMinutes: number;
  expectedMinutes: number;
  lunchAllowedMinutes: number;
};

export type Segment = { startEventId: string; endEventId: string | null; start: Date; end: Date | null; minutes: number };

export type DayCalc = {
  state: JourneyState;
  valid: boolean;
  error?: string;
  clockIn: Date | null;
  clockOut: Date | null;
  lunches: Segment[];
  breaks: Segment[];
  presenceMinutes: number;
  lunchMinutes: number;
  breakMinutes: number; // salidas temporales que NO cuentan como trabajo
  workedMinutes: number;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  overtimeMinutes: number;
  lunchRemainingMinutes: number;
  lunchExcessMinutes: number;
  lastEvent: CalcEvent | null;
  estimatedEnd: Date | null;
};

const mins = (a: Date, b: Date) => Math.max(0, Math.floor((b.getTime() - a.getTime()) / 60000));

/** Ordena eventos por hora; en empate, conserva el orden lógico de la máquina de estados. */
const ORDER: Record<EventType, number> = { CLOCK_IN: 0, LUNCH_START: 1, BREAK_START: 1, LUNCH_END: 2, BREAK_END: 2, CLOCK_OUT: 3 };
export function sortEvents<T extends CalcEvent>(events: T[]): T[] {
  return [...events].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime() || ORDER[a.type] - ORDER[b.type]);
}

export function replayState(events: CalcEvent[]): { state: JourneyState; valid: boolean; error?: string; failedAt?: CalcEvent } {
  let state: JourneyState = "NOT_STARTED";
  let lunches = 0;
  for (const ev of sortEvents(events)) {
    const next: JourneyState | undefined = TRANSITIONS[state][ev.type];
    if (!next) return { state, valid: false, error: invalidTransitionMessage(state, ev.type), failedAt: ev };
    if (ev.type === "LUNCH_START") {
      if (lunches >= 1) return { state, valid: false, error: "Ya registraste tu almuerzo de hoy.", failedAt: ev };
      lunches++;
    }
    state = next;
  }
  return { state, valid: true };
}

/**
 * Calcula la jornada.
 * @param now  hora del servidor, usada para jornadas/almuerzos en curso.
 * @param breakMeta  si una salida temporal cuenta como trabajo (p.ej. gestión laboral).
 */
export function computeDay(events: CalcEvent[], ctx: DayContext, now: Date, breakMeta: Record<string, BreakMeta> = {}): DayCalc {
  const sorted = sortEvents(events);
  const replay = replayState(sorted);
  let clockIn: Date | null = null;
  let clockOut: Date | null = null;
  const lunches: Segment[] = [];
  const breaks: Segment[] = [];
  let open: { kind: "lunch" | "break"; ev: CalcEvent } | null = null;

  for (const ev of sorted) {
    switch (ev.type) {
      case "CLOCK_IN":
        clockIn ??= ev.occurredAt;
        break;
      case "CLOCK_OUT":
        clockOut = ev.occurredAt;
        break;
      case "LUNCH_START":
      case "BREAK_START":
        open = { kind: ev.type === "LUNCH_START" ? "lunch" : "break", ev };
        break;
      case "LUNCH_END":
      case "BREAK_END": {
        if (open) {
          const seg = { startEventId: open.ev.id, endEventId: ev.id, start: open.ev.occurredAt, end: ev.occurredAt, minutes: mins(open.ev.occurredAt, ev.occurredAt) };
          (open.kind === "lunch" ? lunches : breaks).push(seg);
          open = null;
        }
        break;
      }
    }
  }
  const state = replay.state;
  const horizon = clockOut ?? now;
  if (open) {
    const seg = { startEventId: open.ev.id, endEventId: null, start: open.ev.occurredAt, end: null, minutes: mins(open.ev.occurredAt, horizon) };
    (open.kind === "lunch" ? lunches : breaks).push(seg);
  }

  const presenceMinutes = clockIn ? mins(clockIn, horizon) : 0;
  const lunchMinutes = lunches.reduce((s, l) => s + l.minutes, 0);
  const breakMinutes = breaks.filter((b) => !breakMeta[b.startEventId]?.countsAsWork).reduce((s, b) => s + b.minutes, 0);
  const workedMinutes = Math.max(0, presenceMinutes - lunchMinutes - breakMinutes);

  let lateMinutes = 0;
  if (clockIn && ctx.scheduledStart) {
    const m = mins(ctx.scheduledStart, clockIn);
    if (m > ctx.toleranceMinutes) lateMinutes = m;
  }
  let earlyLeaveMinutes = 0;
  if (clockOut && ctx.scheduledEnd) {
    const m = mins(clockOut, ctx.scheduledEnd);
    if (m > ctx.toleranceMinutes) earlyLeaveMinutes = m;
  }
  const overtimeMinutes = clockOut ? Math.max(0, workedMinutes - ctx.expectedMinutes) : 0;

  const lunchUsed = lunchMinutes;
  const lunchRemainingMinutes = Math.max(0, ctx.lunchAllowedMinutes - lunchUsed);
  const lunchExcessMinutes = Math.max(0, lunchUsed - ctx.lunchAllowedMinutes);

  // Hora estimada de salida: entrada + jornada esperada + almuerzo permitido (o real si ya lo excedió) + salidas no laborales.
  let estimatedEnd: Date | null = null;
  if (clockIn && !clockOut) {
    const lunchBudget = lunches.length ? Math.max(lunchUsed, lunches.some((l) => !l.end) ? ctx.lunchAllowedMinutes : lunchUsed) : ctx.lunchAllowedMinutes;
    const expected = ctx.expectedMinutes || 0;
    if (expected > 0) estimatedEnd = new Date(clockIn.getTime() + (expected + lunchBudget + breakMinutes) * 60000);
    else if (ctx.scheduledEnd) estimatedEnd = ctx.scheduledEnd;
  }

  return {
    state,
    valid: replay.valid,
    error: replay.error,
    clockIn,
    clockOut,
    lunches,
    breaks,
    presenceMinutes,
    lunchMinutes,
    breakMinutes,
    workedMinutes,
    lateMinutes,
    earlyLeaveMinutes,
    overtimeMinutes,
    lunchRemainingMinutes,
    lunchExcessMinutes,
    lastEvent: sorted.at(-1) ?? null,
    estimatedEnd,
  };
}

/** Acciones disponibles para el colaborador según el estado. */
export function availableActions(state: JourneyState | "INCOMPLETE", lunchTaken: boolean): EventType[] {
  switch (state) {
    case "NOT_STARTED":
      return ["CLOCK_IN"];
    case "WORKING":
      return [...(lunchTaken ? [] : (["LUNCH_START"] as EventType[])), "BREAK_START", "CLOCK_OUT"];
    case "ON_LUNCH":
      return ["LUNCH_END"];
    case "ON_BREAK":
      return ["BREAK_END"];
    default:
      return [];
  }
}

/** Distancia en metros (Haversine). */
export function distanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
