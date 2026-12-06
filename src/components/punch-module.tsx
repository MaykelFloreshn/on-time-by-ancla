"use client";
import clsx from "clsx";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  LogIn, LogOut, Utensils, UtensilsCrossed, DoorOpen, DoorClosed, CheckCircle2, MapPin, Building2, Home as HomeIcon,
  Briefcase, AlertTriangle, RotateCcw, WifiOff, Timer, Coffee, Hourglass, CalendarCheck2, ShieldAlert,
} from "lucide-react";
import { apiFetch, ApiError, Button, Modal } from "./client";

type EventType = "CLOCK_IN" | "LUNCH_START" | "LUNCH_END" | "BREAK_START" | "BREAK_END" | "CLOCK_OUT";
type Mode = "PRESENCIAL" | "REMOTO" | "EXTERNO";
type State = "NOT_STARTED" | "WORKING" | "ON_LUNCH" | "ON_BREAK" | "CLOSED" | "INCOMPLETE";

export type Snapshot = {
  serverTime: string;
  today: string;
  state: State;
  actions: EventType[];
  day: null | {
    id: string;
    workMode: Mode;
    clockInAt: string | null;
    clockOutAt: string | null;
    lunchAllowedMinutes: number;
    expectedMinutes: number;
    workedMinutes: number;
    lunchMinutes: number;
    breakMinutes: number;
    lateMinutes: number;
    overtimeMinutes: number;
    scheduledEnd: string | null;
  };
  calc: null | {
    lunches: { start: string; end: string | null; minutes: number }[];
    breaks: { start: string; end: string | null; minutes: number; startEventId: string }[];
    workedMinutes: number;
    lunchMinutes: number;
    breakMinutes: number;
    presenceMinutes: number;
    estimatedEnd: string | null;
  };
  events: { id: string; type: EventType; occurredAt: string; workMode: Mode; source: string }[];
  schedule: { isWorkday: boolean; startTime: string | null; endTime: string | null; scheduleName: string | null };
  lunchAllowedMinutes: number;
  allowedModes: Mode[];
  activeBreak: null | { reason: string; breakType: string; countsAsWork: boolean };
  external: null | { activityType: string; client: string | null; project: string | null; description: string };
};

const TZ = "America/Tegucigalpa";
const fmtT = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleTimeString("es-HN", { hour: "numeric", minute: "2-digit", timeZone: TZ }) : "—");
const fmtM = (m: number) => {
  const v = Math.max(0, Math.round(m));
  const h = Math.floor(v / 60);
  return h ? `${h} h ${String(v % 60).padStart(2, "0")} min` : `${v % 60} min`;
};
const mins = (a: string | Date, b: Date) => Math.max(0, Math.floor((b.getTime() - new Date(a).getTime()) / 60000));
const secs = (a: string | Date, b: Date) => Math.max(0, Math.floor((b.getTime() - new Date(a).getTime()) / 1000));

export const EVENT_LABEL: Record<EventType, string> = {
  CLOCK_IN: "Entrada",
  LUNCH_START: "Inicio de almuerzo",
  LUNCH_END: "Regreso de almuerzo",
  BREAK_START: "Salida temporal",
  BREAK_END: "Regreso de salida temporal",
  CLOCK_OUT: "Salida",
};
const ACTION: Record<EventType, { label: string; icon: typeof LogIn; variant: "primary" | "secondary" | "success" | "danger" }> = {
  CLOCK_IN: { label: "Marcar entrada", icon: LogIn, variant: "primary" },
  LUNCH_START: { label: "Iniciar almuerzo", icon: Utensils, variant: "secondary" },
  LUNCH_END: { label: "Regresar de almuerzo", icon: UtensilsCrossed, variant: "primary" },
  BREAK_START: { label: "Salida temporal", icon: DoorOpen, variant: "secondary" },
  BREAK_END: { label: "Registrar regreso", icon: DoorClosed, variant: "primary" },
  CLOCK_OUT: { label: "Registrar salida", icon: LogOut, variant: "secondary" },
};
const MODE_META: Record<Mode, { label: string; icon: typeof Building2; text: string }> = {
  PRESENCIAL: { label: "Presencial", icon: Building2, text: "En las oficinas de Ancla" },
  REMOTO: { label: "Remoto", icon: HomeIcon, text: "Desde una ubicación autorizada" },
  EXTERNO: { label: "Externo", icon: Briefcase, text: "Producción, eventos, visitas, montajes…" },
};
export const STATE_META: Record<State, { label: string; tone: string; dot: string }> = {
  NOT_STARTED: { label: "Sin iniciar", tone: "bg-white/10 text-white/80", dot: "bg-white/50" },
  WORKING: { label: "Jornada activa", tone: "bg-emerald-400/15 text-emerald-200", dot: "bg-emerald-400" },
  ON_LUNCH: { label: "En almuerzo", tone: "bg-amber-400/15 text-amber-200", dot: "bg-amber-400" },
  ON_BREAK: { label: "Salida temporal", tone: "bg-sky-400/15 text-sky-200", dot: "bg-sky-400" },
  CLOSED: { label: "Jornada finalizada", tone: "bg-white/10 text-white/80", dot: "bg-brand-200" },
  INCOMPLETE: { label: "En revisión", tone: "bg-rose-400/15 text-rose-200", dot: "bg-rose-400" },
};
const ACTIVITY_TYPES = ["Producción audiovisual", "Fotografía", "Eventos", "Reuniones", "Visitas comerciales", "Montajes", "Instalaciones", "Otra actividad"];
const BREAK_TYPES = [
  { v: "TRAMITE", l: "Trámite" },
  { v: "COMPRA", l: "Compras" },
  { v: "REUNION", l: "Reunión de trabajo" },
  { v: "TRABAJO", l: "Actividad de trabajo" },
  { v: "PERSONAL", l: "Gestión personal autorizada" },
  { v: "OTRO", l: "Otro" },
];

type Pending = { type: EventType; payload: Record<string, unknown>; requestId: string };
type Confirmation = { message: string; type: EventType; occurredAt: string; warnings: string[] };

function newId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

async function getLocation(): Promise<{ latitude: number; longitude: number; accuracy: number } | null> {
  if (!("geolocation" in navigator)) return null;
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 },
    );
  });
}

export function PunchModule({ initial, assignedMode, hasConsent, compact }: { initial: Snapshot; assignedMode: Mode; hasConsent: boolean; compact?: boolean }) {
  const router = useRouter();
  const [snap, setSnap] = useState(initial);
  const offset = useRef(new Date(initial.serverTime).getTime() - Date.now());
  const [now, setNow] = useState(() => new Date(Date.now() + offset.current));
  const [busy, setBusy] = useState<EventType | null>(null);
  const [error, setError] = useState<{ msg: string; offline: boolean; pending: Pending | null } | null>(null);
  const [confirm, setConfirm] = useState<Confirmation | null>(null);
  const [modal, setModal] = useState<null | "mode" | "break" | "out" | "consent">(null);
  const [consent, setConsent] = useState(hasConsent);
  const [mode, setMode] = useState<Mode>(initial.allowedModes.includes(assignedMode) ? assignedMode : initial.allowedModes[0] ?? assignedMode);
  const [ext, setExt] = useState({ activityType: ACTIVITY_TYPES[0], client: "", project: "", location: "", description: "" });
  const [brk, setBrk] = useState({ breakType: "TRAMITE", reason: "" });
  const consentResolver = useRef<((v: boolean) => void) | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date(Date.now() + offset.current)), 1000);
    return () => clearInterval(id);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const s = await apiFetch<Snapshot>("/api/attendance/today");
      offset.current = new Date(s.serverTime).getTime() - Date.now();
      setSnap(s);
    } catch {
      /* se mantiene el último estado */
    }
  }, []);
  useEffect(() => {
    const onVis = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [refresh]);

  const dayMode: Mode = snap.day?.workMode ?? mode;

  async function askConsent(): Promise<boolean> {
    if (consent) return true;
    setModal("consent");
    return new Promise((resolve) => (consentResolver.current = resolve));
  }

  async function send(p: Pending) {
    setBusy(p.type);
    setError(null);
    try {
      const r = await apiFetch<{ message: string; type: EventType; occurredAt: string; warnings: string[]; duplicate?: boolean }>("/api/attendance/punch", {
        body: { type: p.type, clientRequestId: p.requestId, ...p.payload },
      });
      setConfirm({ message: r.message, type: r.type, occurredAt: r.occurredAt, warnings: r.warnings ?? [] });
      setModal(null);
      await refresh();
      router.refresh(); // actualiza los paneles del servidor (movimientos de hoy, resumen semanal)
    } catch (e) {
      const err = e as ApiError;
      // Si falla la red, la marcación NO se considera registrada. Se puede reintentar con el mismo identificador (idempotente).
      setError({ msg: err.message, offline: err.offline, pending: err.offline || err.status >= 500 ? p : null });
      if (!err.offline) await refresh();
    } finally {
      setBusy(null);
    }
  }

  async function withLocation(base: Record<string, unknown>, m: Mode) {
    if (m !== "PRESENCIAL") return base;
    const ok = await askConsent();
    if (!ok) return base;
    const loc = await getLocation();
    return { ...base, location: loc };
  }

  async function act(type: EventType) {
    if (type === "CLOCK_IN") {
      if (snap.allowedModes.length > 1 || mode === "EXTERNO") return setModal("mode");
      return send({ type, payload: await withLocation({ workMode: mode }, mode), requestId: newId() });
    }
    if (type === "BREAK_START") return setModal("break");
    if (type === "CLOCK_OUT") return setModal("out");
    return send({ type, payload: {}, requestId: newId() });
  }

  async function confirmClockIn() {
    const payload: Record<string, unknown> = { workMode: mode };
    if (mode === "EXTERNO") payload.external = { ...ext, client: ext.client || null, project: ext.project || null, location: ext.location || null };
    setModal(null);
    await send({ type: "CLOCK_IN", payload: await withLocation(payload, mode), requestId: newId() });
  }

  // Valores en vivo
  const live = useMemo(() => {
    const d = snap.day;
    const c = snap.calc;
    if (!d || !c || !d.clockInAt) return null;
    const horizon = d.clockOutAt ? new Date(d.clockOutAt) : now;
    const openLunch = c.lunches.find((l) => !l.end);
    const closedLunch = c.lunches.filter((l) => l.end).reduce((s, l) => s + l.minutes, 0);
    const lunchNow = closedLunch + (openLunch ? mins(openLunch.start, horizon) : 0);
    const openBreak = c.breaks.find((b) => !b.end);
    const breakNow = c.breakMinutes + (openBreak && !snap.activeBreak?.countsAsWork ? mins(openBreak.start, horizon) : 0);
    const presence = mins(d.clockInAt, horizon);
    const workedSec = Math.max(0, secs(d.clockInAt, horizon) - lunchNow * 60 - breakNow * 60);
    return { presence, lunchNow, breakNow, worked: Math.floor(workedSec / 60), workedSec, openLunch, openBreak };
  }, [snap, now]);

  const state = snap.state;
  const meta = STATE_META[state];
  const allowed = snap.day?.lunchAllowedMinutes ?? snap.lunchAllowedMinutes;
  const lunchElapsedSec = live?.openLunch ? secs(live.openLunch.start, now) : 0;
  const lunchPct = Math.min(1, lunchElapsedSec / 60 / Math.max(1, allowed));
  const lunchOver = lunchElapsedSec / 60 > allowed;
  const hhmmss = (s: number) => `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  const clock = now.toLocaleTimeString("es-HN", { hour: "numeric", minute: "2-digit", second: "2-digit", timeZone: TZ });

  return (
    <div className={clsx("overflow-hidden rounded-3xl bg-navy text-white shadow-lift", compact && "rounded-[28px]")}>
      <div className="relative px-6 pb-6 pt-6 sm:px-8 sm:pt-8">
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -right-24 -top-32 h-80 w-80 rounded-full bg-brand/50 blur-3xl" />
          <div className="absolute -right-10 -top-10 h-56 w-56 rounded-full border border-white/[0.07]" />
          <div className="absolute right-10 top-10 h-28 w-28 rounded-full border border-white/[0.05]" />
        </div>
        <div className="relative flex flex-wrap items-center justify-between gap-3">
          <span className={clsx("inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold", meta.tone)}>
            <span className={clsx("h-2 w-2 rounded-full", meta.dot, (state === "WORKING" || state === "ON_LUNCH" || state === "ON_BREAK") && "animate-pulse")} />
            {meta.label}
          </span>
          {snap.day && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-3 py-1 text-xs text-white/70">
              {(() => {
                const I = MODE_META[snap.day.workMode].icon;
                return <I className="h-3.5 w-3.5" />;
              })()}
              {MODE_META[snap.day.workMode].label}
            </span>
          )}
        </div>

        <div className="relative mt-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
          <div>
            <div className="text-xs font-medium uppercase tracking-[0.18em] text-white/40">Hora oficial · Tegucigalpa</div>
            <div className="mt-1 whitespace-nowrap text-[40px] font-light tabular-nums tracking-tight sm:text-[52px] 2xl:text-6xl" suppressHydrationWarning>
              {clock}
            </div>
          </div>
          {live && state !== "NOT_STARTED" && (
            <div className="sm:text-right">
              <div className="text-xs font-medium uppercase tracking-[0.18em] text-white/40">Tiempo trabajado</div>
              <div className="mt-1 text-3xl font-semibold tabular-nums tracking-tight text-brand-100">{hhmmss(live.workedSec)}</div>
            </div>
          )}
        </div>

        {state === "ON_LUNCH" && live?.openLunch && (
          <div className="relative mt-6 flex items-center gap-5 rounded-2xl bg-white/[0.05] p-4 ring-1 ring-white/[0.06]">
            <svg viewBox="0 0 64 64" className="h-16 w-16 -rotate-90 shrink-0">
              <circle cx="32" cy="32" r="27" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="6" />
              <circle cx="32" cy="32" r="27" fill="none" stroke={lunchOver ? "#FB7185" : lunchPct > 0.83 ? "#FBBF24" : "#7FA1C3"} strokeWidth="6" strokeLinecap="round" strokeDasharray={`${lunchPct * 169.6} 169.6`} className="transition-all duration-1000" />
            </svg>
            <div className="min-w-0">
              <div className="text-xs text-white/50">Almuerzo desde las {fmtT(live.openLunch.start)}</div>
              <div className="mt-0.5 text-2xl font-semibold tabular-nums">{hhmmss(lunchElapsedSec)}</div>
              <div className={clsx("mt-0.5 text-sm", lunchOver ? "text-rose-300" : "text-white/70")}>
                {lunchOver ? `Excediste ${fmtM(lunchElapsedSec / 60 - allowed)} el tiempo de referencia` : `Te quedan ${fmtM(allowed - lunchElapsedSec / 60)} de ${fmtM(allowed)}`}
              </div>
            </div>
          </div>
        )}
        {state === "ON_BREAK" && live?.openBreak && (
          <div className="relative mt-6 flex items-center gap-4 rounded-2xl bg-white/[0.05] p-4 ring-1 ring-white/[0.06]">
            <div className="grid h-12 w-12 place-items-center rounded-xl bg-sky-400/15 text-sky-200"><DoorOpen className="h-6 w-6" /></div>
            <div>
              <div className="text-xs text-white/50">Salida temporal desde las {fmtT(live.openBreak.start)} · {snap.activeBreak?.reason}</div>
              <div className="mt-0.5 text-2xl font-semibold tabular-nums">{hhmmss(secs(live.openBreak.start, now))}</div>
            </div>
          </div>
        )}

        {/* Acciones */}
        <div className="relative mt-7">
          {snap.actions.length > 0 ? (
            <div className={clsx("grid gap-3", snap.actions.length === 1 ? "grid-cols-1" : snap.actions.length === 2 ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3")}>
              {snap.actions.map((t, idx) => {
                const a = ACTION[t];
                const primary = idx === 0;
                return (
                  <button
                    key={t}
                    onClick={() => act(t)}
                    disabled={busy !== null}
                    className={clsx(
                      "group relative flex items-center justify-center gap-2.5 overflow-hidden rounded-2xl font-semibold transition active:scale-[0.98] disabled:opacity-60",
                      snap.actions.length === 1 ? "h-16 text-lg" : "h-14 text-[15px]",
                      primary ? "bg-white text-navy shadow-[0_8px_30px_-6px_rgba(255,255,255,0.25)] hover:bg-brand-50" : "bg-white/[0.07] text-white ring-1 ring-inset ring-white/10 hover:bg-white/[0.12]",
                      snap.actions.length === 3 && idx === 0 && "col-span-2 sm:col-span-1",
                    )}
                  >
                    {busy === t ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-current border-t-transparent" /> : <a.icon className="h-5 w-5" />}
                    {a.label}
                  </button>
                );
              })}
            </div>
          ) : state === "CLOSED" ? (
            <div className="flex items-center gap-3 rounded-2xl bg-white/[0.05] p-4 text-sm text-white/80 ring-1 ring-white/[0.06]">
              <CalendarCheck2 className="h-5 w-5 text-brand-200" /> Completaste tu jornada de hoy. ¡Buen trabajo!
            </div>
          ) : state === "INCOMPLETE" ? (
            <div className="flex items-start gap-3 rounded-2xl bg-rose-400/10 p-4 text-sm text-rose-100 ring-1 ring-rose-300/20">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
              <div>Tu jornada quedó incompleta y está en revisión. Puedes solicitar una corrección desde <a className="font-semibold underline" href="/historial">Mi historial</a>.</div>
            </div>
          ) : null}
        </div>

        {error && (
          <div className="relative mt-4 flex items-start gap-3 rounded-2xl bg-rose-500/15 p-4 text-sm text-rose-100 ring-1 ring-rose-300/20" role="alert">
            {error.offline ? <WifiOff className="mt-0.5 h-5 w-5 shrink-0" /> : <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />}
            <div className="flex-1">
              <div className="font-semibold">{error.offline ? "Marcación NO registrada" : "No se pudo registrar"}</div>
              <div className="mt-0.5 text-rose-100/90">{error.msg}</div>
            </div>
            {error.pending && (
              <button onClick={() => send(error.pending!)} disabled={busy !== null} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-navy">
                <RotateCcw className="h-3.5 w-3.5" /> Reintentar
              </button>
            )}
          </div>
        )}
      </div>

      {/* Indicadores */}
      <div className="grid grid-cols-2 border-t border-white/[0.06] bg-navy-800/60 sm:grid-cols-4">
        {[
          { icon: Timer, label: "Entrada", value: fmtT(snap.day?.clockInAt) },
          { icon: Coffee, label: "Almuerzo", value: live ? `${fmtM(live.lunchNow)}` : `${fmtM(0)}`, sub: `de ${fmtM(allowed)}` },
          { icon: Hourglass, label: state === "CLOSED" ? "Salida" : "Salida estimada", value: state === "CLOSED" ? fmtT(snap.day?.clockOutAt) : fmtT(snap.calc?.estimatedEnd), sub: snap.schedule.endTime ? `Horario ${snap.schedule.startTime}–${snap.schedule.endTime}` : snap.schedule.scheduleName ? "Día libre según horario" : "Sin horario asignado" },
          { icon: MapPin, label: "Modalidad", value: MODE_META[dayMode].label, sub: snap.external ? snap.external.client ?? snap.external.activityType : undefined },
        ].map((k, i) => (
          <div key={k.label} className={clsx("px-5 py-4 sm:px-6", i % 2 === 1 && "border-l border-white/[0.06]", i >= 2 && "border-t border-white/[0.06] sm:border-t-0", i === 2 && "sm:border-l")}>
            <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-white/40">
              <k.icon className="h-3.5 w-3.5" /> {k.label}
            </div>
            <div className="mt-1 truncate text-[17px] font-semibold tabular-nums">{k.value}</div>
            {k.sub && <div className="truncate text-[11px] text-white/40">{k.sub}</div>}
          </div>
        ))}
      </div>

      {/* Modal: modalidad / externo */}
      <Modal
        open={modal === "mode"}
        onClose={() => setModal(null)}
        title="Marcar entrada"
        subtitle="Confirma la modalidad de tu jornada de hoy"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(null)}>Cancelar</Button>
            <Button icon={LogIn} loading={busy === "CLOCK_IN"} onClick={confirmClockIn} disabled={mode === "EXTERNO" && (!ext.description.trim() || ext.description.trim().length < 3)}>
              Marcar entrada
            </Button>
          </>
        }
      >
        <div className="grid gap-2.5 text-ink">
          {snap.allowedModes.map((m) => {
            const M = MODE_META[m];
            return (
              <button key={m} type="button" onClick={() => setMode(m)} className={clsx("flex items-center gap-3 rounded-2xl p-3.5 text-left ring-1 transition", mode === m ? "bg-brand-50 ring-2 ring-brand" : "ring-slate-200 hover:bg-slate-50")}>
                <div className={clsx("grid h-10 w-10 place-items-center rounded-xl", mode === m ? "bg-brand text-white" : "bg-slate-100 text-ink-soft")}><M.icon className="h-5 w-5" /></div>
                <div>
                  <div className="text-sm font-semibold">{M.label}{m === assignedMode && <span className="ml-2 text-xs font-normal text-ink-soft">(asignada)</span>}</div>
                  <div className="text-xs text-ink-soft">{M.text}</div>
                </div>
              </button>
            );
          })}
        </div>
        {mode === "EXTERNO" && (
          <div className="mt-5 grid gap-3 text-ink">
            <label className="block"><span className="label">Tipo de actividad</span>
              <select className="input" value={ext.activityType} onChange={(e) => setExt({ ...ext, activityType: e.target.value })}>{ACTIVITY_TYPES.map((a) => <option key={a}>{a}</option>)}</select>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block"><span className="label">Cliente</span><input className="input" value={ext.client} onChange={(e) => setExt({ ...ext, client: e.target.value })} maxLength={160} /></label>
              <label className="block"><span className="label">Proyecto</span><input className="input" value={ext.project} onChange={(e) => setExt({ ...ext, project: e.target.value })} maxLength={160} /></label>
            </div>
            <label className="block"><span className="label">Lugar</span><input className="input" value={ext.location} onChange={(e) => setExt({ ...ext, location: e.target.value })} maxLength={200} placeholder="Ej. Estudio, locación del cliente…" /></label>
            <label className="block"><span className="label">Descripción de la actividad *</span><textarea className="input min-h-[80px]" value={ext.description} onChange={(e) => setExt({ ...ext, description: e.target.value })} maxLength={500} required /></label>
          </div>
        )}
        {mode === "PRESENCIAL" && <p className="mt-4 text-xs text-ink-soft">Para jornadas presenciales se solicitará tu ubicación para validar la geocerca de la oficina{consent ? "" : " (con tu consentimiento)"}.</p>}
      </Modal>

      {/* Modal: salida temporal */}
      <Modal
        open={modal === "break"}
        onClose={() => setModal(null)}
        title="Salida temporal"
        subtitle="Registra el motivo de tu salida durante la jornada"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(null)}>Cancelar</Button>
            <Button icon={DoorOpen} loading={busy === "BREAK_START"} disabled={brk.reason.trim().length < 2} onClick={() => send({ type: "BREAK_START", payload: { breakInfo: brk }, requestId: newId() })}>
              Registrar salida temporal
            </Button>
          </>
        }
      >
        <div className="grid gap-3 text-ink">
          <label className="block"><span className="label">Tipo de salida</span>
            <select className="input" value={brk.breakType} onChange={(e) => setBrk({ ...brk, breakType: e.target.value })}>{BREAK_TYPES.map((b) => <option key={b.v} value={b.v}>{b.l}</option>)}</select>
          </label>
          <label className="block"><span className="label">Motivo *</span><input className="input" value={brk.reason} onChange={(e) => setBrk({ ...brk, reason: e.target.value })} maxLength={200} placeholder="Ej. Depósito en el banco" /></label>
          <p className="text-xs text-ink-soft">Las salidas por reunión o actividad de trabajo cuentan como tiempo laborado. Las personales pueden requerir revisión de tu supervisor.</p>
        </div>
      </Modal>

      {/* Modal: salida */}
      <Modal
        open={modal === "out"}
        onClose={() => setModal(null)}
        title="¿Registrar tu salida?"
        subtitle="Esta acción finaliza tu jornada de hoy"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(null)}>Cancelar</Button>
            <Button icon={LogOut} loading={busy === "CLOCK_OUT"} onClick={async () => send({ type: "CLOCK_OUT", payload: await withLocation({}, dayMode), requestId: newId() })}>
              Registrar salida
            </Button>
          </>
        }
      >
        {live && (
          <dl className="grid grid-cols-2 gap-3 text-sm text-ink">
            <div className="rounded-xl bg-slate-50 p-3"><dt className="text-xs text-ink-soft">Entrada</dt><dd className="font-semibold">{fmtT(snap.day?.clockInAt)}</dd></div>
            <div className="rounded-xl bg-slate-50 p-3"><dt className="text-xs text-ink-soft">Trabajado</dt><dd className="font-semibold">{fmtM(live.worked)}</dd></div>
            <div className="rounded-xl bg-slate-50 p-3"><dt className="text-xs text-ink-soft">Almuerzo</dt><dd className="font-semibold">{fmtM(live.lunchNow)}</dd></div>
            <div className="rounded-xl bg-slate-50 p-3"><dt className="text-xs text-ink-soft">Horario</dt><dd className="font-semibold">{snap.schedule.endTime ? `hasta ${snap.schedule.endTime}` : "—"}</dd></div>
          </dl>
        )}
      </Modal>

      {/* Modal: consentimiento de ubicación */}
      <Modal
        open={modal === "consent"}
        onClose={() => {
          setModal(null);
          consentResolver.current?.(false);
        }}
        title="Validación de ubicación"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => { setModal(null); consentResolver.current?.(false); }}>Ahora no</Button>
            <Button icon={MapPin} onClick={async () => {
              try { await apiFetch("/api/me/consent", { body: { consent: true } }); setConsent(true); } catch { /* sigue sin consentimiento */ }
              setModal(null);
              consentResolver.current?.(true);
            }}>Aceptar</Button>
          </>
        }
      >
        <p className="text-sm text-ink-soft">
          Para las jornadas <b className="text-ink">presenciales</b>, ON TIME puede guardar las coordenadas de tu dispositivo al marcar entrada y salida, solo para validar que estás en la oficina. No se rastrea tu ubicación en ningún otro momento. Puedes revocar este consentimiento en tu perfil.
        </p>
        <p className="mt-3 text-xs text-ink-faint">Si no aceptas, tu marcación se registrará igualmente y podría enviarse a revisión según la política de la empresa.</p>
      </Modal>

      {/* Confirmación */}
      <Modal open={!!confirm} onClose={() => setConfirm(null)} title="" size="sm" footer={<Button className="w-full" onClick={() => setConfirm(null)}>Entendido</Button>}>
        {confirm && (
          <div className="-mt-6 text-center text-ink">
            <div className="relative mx-auto mb-4 grid h-16 w-16 place-items-center">
              <span className="absolute inset-0 animate-pulse-ring rounded-full bg-emerald-400/40" />
              <div className="relative grid h-16 w-16 place-items-center rounded-full bg-emerald-500 text-white"><CheckCircle2 className="h-8 w-8" /></div>
            </div>
            <div className="text-lg font-semibold leading-snug">{confirm.message}</div>
            <div className="mx-auto mt-4 grid max-w-xs grid-cols-3 gap-2 rounded-2xl bg-slate-50 p-3 text-left text-xs">
              <div><div className="text-ink-soft">Hora</div><div className="mt-0.5 text-sm font-semibold">{fmtT(confirm.occurredAt)}</div></div>
              <div><div className="text-ink-soft">Fecha</div><div className="mt-0.5 text-sm font-semibold">{new Date(confirm.occurredAt).toLocaleDateString("es-HN", { day: "numeric", month: "short", timeZone: TZ })}</div></div>
              <div><div className="text-ink-soft">Movimiento</div><div className="mt-0.5 text-sm font-semibold">{EVENT_LABEL[confirm.type]}</div></div>
            </div>
            {confirm.warnings.map((w) => (
              <div key={w} className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-left text-xs text-amber-900"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{w}</div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
