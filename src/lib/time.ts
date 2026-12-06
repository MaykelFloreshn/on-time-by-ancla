/**
 * Utilidades de tiempo. La zona horaria oficial es America/Tegucigalpa.
 * Regla: toda marcación usa `new Date()` del SERVIDOR. Nunca se acepta la hora del dispositivo.
 */
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { es } from "date-fns/locale";

export const OFFICIAL_TZ = process.env.APP_TIMEZONE || "America/Tegucigalpa";

/** Fecha laboral local (YYYY-MM-DD) de un instante. */
export function localDateOf(instant: Date, tz = OFFICIAL_TZ): string {
  return formatInTimeZone(instant, tz, "yyyy-MM-dd");
}

/** Día de la semana local (0=domingo … 6=sábado). */
export function localWeekday(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Convierte fecha local + "HH:mm" a instante UTC. */
export function localDateTimeToInstant(dateStr: string, hhmm: string, tz = OFFICIAL_TZ): Date {
  return fromZonedTime(`${dateStr}T${hhmm}:00`, tz);
}

/** Inicio (00:00 local) de una fecha como instante. */
export function startOfLocalDay(dateStr: string, tz = OFFICIAL_TZ): Date {
  return fromZonedTime(`${dateStr}T00:00:00`, tz);
}

export function addDaysStr(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function eachDate(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDaysStr(d, 1)) out.push(d);
  return out;
}

/** Lunes de la semana de una fecha. */
export function startOfWeekStr(dateStr: string): string {
  const wd = localWeekday(dateStr);
  return addDaysStr(dateStr, wd === 0 ? -6 : 1 - wd);
}

export function startOfMonthStr(dateStr: string): string {
  return dateStr.slice(0, 8) + "01";
}

export function endOfMonthStr(dateStr: string): string {
  const [y, m] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

export function minutesBetween(a: Date, b: Date): number {
  return Math.max(0, Math.floor((b.getTime() - a.getTime()) / 60000));
}

export function fmtTime(instant: Date | string | null | undefined, tz = OFFICIAL_TZ): string {
  if (!instant) return "—";
  return formatInTimeZone(new Date(instant), tz, "h:mm a", { locale: es }).replace("a. m.", "a. m.").replace("p. m.", "p. m.");
}

export function fmtDate(instantOrDate: Date | string, tz = OFFICIAL_TZ, pattern = "EEEE d 'de' MMMM, yyyy"): string {
  const v = typeof instantOrDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(instantOrDate)
    ? fromZonedTime(`${instantOrDate}T12:00:00`, tz)
    : new Date(instantOrDate);
  return formatInTimeZone(v, tz, pattern, { locale: es });
}

export function fmtDateTime(instant: Date | string | null | undefined, tz = OFFICIAL_TZ): string {
  if (!instant) return "—";
  return formatInTimeZone(new Date(instant), tz, "dd/MM/yyyy h:mm a", { locale: es });
}

/** 125 → "2 h 05 min" */
export function fmtMinutes(min: number | null | undefined): string {
  const m = Math.max(0, Math.round(min ?? 0));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r} min`;
  return `${h} h ${String(r).padStart(2, "0")} min`;
}

export function greeting(instant: Date, tz = OFFICIAL_TZ): string {
  const h = Number(formatInTimeZone(instant, tz, "H"));
  if (h < 5) return "Buenas noches";
  if (h < 12) return "Buenos días";
  if (h < 19) return "Buenas tardes";
  return "Buenas noches";
}

export function isValidHHmm(v: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
}

export function isValidDateStr(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(v + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}
