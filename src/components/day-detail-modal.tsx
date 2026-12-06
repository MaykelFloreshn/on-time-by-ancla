"use client";
import clsx from "clsx";
import { useCallback, useEffect, useState } from "react";
import { PencilLine, Plus, Ban, Send, MapPin, MapPinOff, Loader2, History, Trash2, AlertTriangle } from "lucide-react";
import { apiFetch, Button, Modal, useAction } from "./client";
import { EVENT_LABEL } from "./punch-module";

type Ev = { id: string; type: keyof typeof EVENT_LABEL; occurredAt: string; recordedAt: string; source: string; workMode: string; geofenceResult: string; hasLocation: boolean; notes: string | null; voidedAt: string | null; voidReason: string | null; createdBy: string | null; voidedBy: string | null };
type Detail = {
  day: { id: string; workDate: string; workMode: string; status: string; clockInAt: string | null; clockOutAt: string | null; presenceMinutes: number; workedMinutes: number; lunchMinutes: number; breakMinutes: number; lateMinutes: number; earlyLeaveMinutes: number; overtimeMinutes: number; expectedMinutes: number; lunchAllowedMinutes: number };
  employeeName: string;
  events: Ev[];
  lunches: { id: string; usedMinutes: number | null; excessMinutes: number | null; status: string; allowedMinutes: number }[];
  breaks: { id: string; reason: string; breakType: string; usedMinutes: number | null; authorizationStatus: string; countsAsWork: boolean }[];
  incidents: { id: string; type: string; status: string; description: string }[];
  external: { activityType: string; client: string | null; project: string | null; location: string | null; description: string } | null;
  corrections: { id: string; eventType: string; requestedAt: string; status: string; reason: string }[];
  canCorrect: boolean;
  isOwn: boolean;
  canDelete?: boolean;
};

const TZ = "America/Tegucigalpa";
const t = (d: string | null) => (d ? new Date(d).toLocaleTimeString("es-HN", { hour: "numeric", minute: "2-digit", timeZone: TZ }) : "—");
const hhmm = (d: string) => new Date(d).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ });
const m = (v: number) => (v >= 60 ? `${Math.floor(v / 60)} h ${String(v % 60).padStart(2, "0")} min` : `${v} min`);
const STATUS: Record<string, string> = { WORKING: "En curso", ON_LUNCH: "En almuerzo", ON_BREAK: "Salida temporal", CLOSED: "Completa", INCOMPLETE: "Incompleta (en revisión)" };
const MODE: Record<string, string> = { PRESENCIAL: "Presencial", REMOTO: "Remoto", EXTERNO: "Externo" };
const GEO: Record<string, string> = { INSIDE: "Dentro de geocerca", OUTSIDE: "Fuera de geocerca", UNAVAILABLE: "Sin ubicación", NOT_REQUIRED: "" };
const CSTATUS: Record<string, string> = { PENDING: "Pendiente", APPROVED: "Aplicada", REJECTED: "Rechazada", CANCELLED: "Cancelada" };
const TYPES = Object.keys(EVENT_LABEL) as (keyof typeof EVENT_LABEL)[];

export function DayDetailModal({ dayId, onClose, onChanged }: { dayId: string | null; onClose: () => void; onChanged?: () => void }) {
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [form, setForm] = useState<null | { mode: "ADD" | "REPLACE" | "VOID" | "REQUEST"; type: keyof typeof EVENT_LABEL; targetEventId?: string; time: string; reason: string }>(null);
  const { run, loading } = useAction();
  const [del, setDel] = useState<null | { reason: string; confirm: string }>(null);

  const load = useCallback(async () => {
    if (!dayId) return;
    setErr(null);
    try {
      setD(await apiFetch<Detail>(`/api/attendance/days/${dayId}`));
    } catch (e) {
      setErr((e as Error).message);
    }
  }, [dayId]);
  useEffect(() => {
    setD(null);
    setForm(null);
    setDel(null);
    load();
  }, [load]);

  async function submit() {
    if (!d || !form) return;
    const date = d.day.workDate;
    const ok =
      form.mode === "REQUEST"
        ? await run(() => apiFetch("/api/attendance/correction-requests", { body: { attendanceDayId: d.day.id, eventType: form.type, targetEventId: form.targetEventId ?? null, date, time: form.time, reason: form.reason } }), "Solicitud de corrección enviada a Recursos Humanos")
        : await run(
            () =>
              apiFetch("/api/admin/attendance/correct", {
                body:
                  form.mode === "VOID"
                    ? { action: "VOID", dayId: d.day.id, targetEventId: form.targetEventId, reason: form.reason }
                    : form.mode === "REPLACE"
                      ? { action: "REPLACE", dayId: d.day.id, targetEventId: form.targetEventId, date, time: form.time, reason: form.reason }
                      : { action: "ADD", dayId: d.day.id, type: form.type, date, time: form.time, reason: form.reason },
              }),
            "Corrección aplicada y registrada en auditoría",
          );
    if (ok !== undefined) {
      setForm(null);
      await load();
      onChanged?.();
    }
  }

  return (
    <Modal open={!!dayId} onClose={onClose} size="lg" title={d ? `Jornada del ${new Date(d.day.workDate + "T12:00:00").toLocaleDateString("es-HN", { weekday: "long", day: "numeric", month: "long" })}` : "Detalle de jornada"} subtitle={d ? `${d.employeeName} · ${MODE[d.day.workMode]} · ${STATUS[d.day.status]}` : undefined}>
      {err && <div className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{err}</div>}
      {!d && !err && <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-ink-faint" /></div>}
      {d && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ["Entrada", t(d.day.clockInAt)],
              ["Salida", t(d.day.clockOutAt)],
              ["Trabajado", m(d.day.workedMinutes)],
              ["Almuerzo", `${m(d.day.lunchMinutes)} / ${m(d.day.lunchAllowedMinutes)}`],
              ["Presencia", m(d.day.presenceMinutes)],
              ["Tardanza", d.day.lateMinutes ? m(d.day.lateMinutes) : "—"],
              ["Salida anticipada", d.day.earlyLeaveMinutes ? m(d.day.earlyLeaveMinutes) : "—"],
              ["Horas extra", d.day.overtimeMinutes ? m(d.day.overtimeMinutes) : "—"],
            ].map(([k, v]) => (
              <div key={k} className="rounded-xl bg-slate-50 px-3 py-2.5">
                <div className="text-[11px] text-ink-soft">{k}</div>
                <div className="text-sm font-semibold tabular-nums">{v}</div>
              </div>
            ))}
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <h4 className="text-sm font-semibold">Movimientos</h4>
              {d.canCorrect && !form && (
                <Button size="sm" variant="secondary" icon={Plus} onClick={() => setForm({ mode: "ADD", type: "CLOCK_OUT", time: "17:00", reason: "" })}>Agregar movimiento</Button>
              )}
              {d.isOwn && !form && (
                <Button size="sm" variant="secondary" icon={Send} onClick={() => setForm({ mode: "REQUEST", type: "CLOCK_OUT", time: "17:00", reason: "" })}>Solicitar corrección</Button>
              )}
            </div>
            <ul className="divide-y divide-slate-100 rounded-2xl ring-1 ring-slate-100">
              {d.events.map((e) => (
                <li key={e.id} className={clsx("flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm", e.voidedAt && "bg-rose-50/40")}>
                  <span className={clsx("w-[76px] whitespace-nowrap font-semibold tabular-nums", e.voidedAt && "text-ink-faint line-through")}>{t(e.occurredAt)}</span>
                  <span className={clsx("min-w-0 flex-1", e.voidedAt && "text-ink-faint line-through")}>{EVENT_LABEL[e.type]}</span>
                  {e.geofenceResult !== "NOT_REQUIRED" && (
                    <span className={clsx("inline-flex items-center gap-1 text-xs", e.geofenceResult === "INSIDE" ? "text-emerald-600" : "text-amber-600")}>
                      {e.geofenceResult === "INSIDE" ? <MapPin className="h-3 w-3" /> : <MapPinOff className="h-3 w-3" />} {GEO[e.geofenceResult]}
                    </span>
                  )}
                  {e.source === "ADMIN_CORRECTION" && <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-medium text-violet-700"><PencilLine className="h-3 w-3" /> Corregido por {e.createdBy}</span>}
                  {d.canCorrect && !e.voidedAt && !form && (
                    <span className="ml-auto flex gap-1">
                      <button className="rounded-lg px-2 py-1 text-xs font-medium text-brand hover:bg-brand-50" onClick={() => setForm({ mode: "REPLACE", type: e.type, targetEventId: e.id, time: hhmm(e.occurredAt), reason: "" })}>Corregir hora</button>
                      <button className="rounded-lg px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50" onClick={() => setForm({ mode: "VOID", type: e.type, targetEventId: e.id, time: hhmm(e.occurredAt), reason: "" })}><Ban className="inline h-3 w-3" /> Anular</button>
                    </span>
                  )}
                  {d.isOwn && !e.voidedAt && !form && (
                    <button className="ml-auto rounded-lg px-2 py-1 text-xs font-medium text-brand hover:bg-brand-50" onClick={() => setForm({ mode: "REQUEST", type: e.type, targetEventId: e.id, time: hhmm(e.occurredAt), reason: "" })}>Corregir</button>
                  )}
                  {e.voidedAt && <div className="w-full pl-[88px] text-xs text-rose-600">Anulado por {e.voidedBy}: {e.voidReason} · el registro original se conserva</div>}
                  {e.source === "ADMIN_CORRECTION" && e.notes && <div className="w-full pl-[88px] text-xs text-ink-soft">{e.notes}</div>}
                </li>
              ))}
              {!d.events.length && <li className="px-4 py-6 text-center text-sm text-ink-soft">Sin movimientos vigentes</li>}
            </ul>
          </div>

          {form && (
            <div className="rounded-2xl bg-brand-50/60 p-4 ring-1 ring-brand-100">
              <div className="mb-3 text-sm font-semibold">
                {form.mode === "ADD" && "Agregar movimiento faltante"}
                {form.mode === "REPLACE" && `Corregir hora de: ${EVENT_LABEL[form.type]}`}
                {form.mode === "VOID" && `Anular: ${EVENT_LABEL[form.type]}`}
                {form.mode === "REQUEST" && "Solicitar corrección a Recursos Humanos"}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {(form.mode === "ADD" || (form.mode === "REQUEST" && !form.targetEventId)) && (
                  <label className="block"><span className="label">Movimiento</span>
                    <select className="input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as keyof typeof EVENT_LABEL })}>{TYPES.map((x) => <option key={x} value={x}>{EVENT_LABEL[x]}</option>)}</select>
                  </label>
                )}
                {form.mode !== "VOID" && (
                  <label className="block"><span className="label">Hora correcta ({d.day.workDate})</span><input type="time" className="input" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} /></label>
                )}
                <label className="block sm:col-span-2"><span className="label">Motivo (obligatorio)</span><textarea className="input min-h-[70px]" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} maxLength={500} /></label>
              </div>
              <p className="mt-2 text-xs text-ink-soft">El registro original nunca se elimina: queda anulado con tu usuario, la fecha y el motivo en la auditoría.</p>
              <div className="mt-3 flex justify-end gap-2">
                <Button size="sm" variant="secondary" onClick={() => setForm(null)}>Cancelar</Button>
                <Button size="sm" loading={loading} disabled={form.reason.trim().length < 5} onClick={submit}>{form.mode === "REQUEST" ? "Enviar solicitud" : "Aplicar corrección"}</Button>
              </div>
            </div>
          )}

          {(d.lunches.length > 0 || d.breaks.length > 0) && (
            <div className="grid gap-3 sm:grid-cols-2">
              {d.lunches.map((l) => (
                <div key={l.id} className="rounded-xl bg-amber-50/60 p-3 text-sm ring-1 ring-amber-100">
                  <div className="font-medium">Almuerzo · {l.usedMinutes ?? "en curso"}{l.usedMinutes != null && " min"}</div>
                  <div className="text-xs text-ink-soft">Permitido {l.allowedMinutes} min{l.excessMinutes ? ` · exceso ${l.excessMinutes} min` : ""} · {({ WITHIN: "Dentro del tiempo", EXCEEDED: "Excedido", AUTHORIZED: "Exceso autorizado", ACTIVE: "En curso" } as Record<string, string>)[l.status]}</div>
                </div>
              ))}
              {d.breaks.map((b) => (
                <div key={b.id} className="rounded-xl bg-sky-50/60 p-3 text-sm ring-1 ring-sky-100">
                  <div className="font-medium">Salida temporal · {b.usedMinutes ?? "en curso"}{b.usedMinutes != null && " min"}</div>
                  <div className="text-xs text-ink-soft">{b.reason} · {({ NOT_REQUIRED: "No requiere autorización", PENDING: "Pendiente de revisión", APPROVED: "Aprobada", REJECTED: "No autorizada" } as Record<string, string>)[b.authorizationStatus]}{b.countsAsWork ? " · cuenta como trabajo" : ""}</div>
                </div>
              ))}
            </div>
          )}
          {d.external && (
            <div className="rounded-xl bg-slate-50 p-3 text-sm">
              <div className="font-medium">{d.external.activityType}{d.external.client ? ` · ${d.external.client}` : ""}{d.external.project ? ` · ${d.external.project}` : ""}</div>
              <div className="text-xs text-ink-soft">{d.external.location}</div>
              <p className="mt-1 text-ink-soft">{d.external.description}</p>
            </div>
          )}
          {d.canDelete && !form && !del && (
            <div className="flex justify-end border-t border-slate-100 pt-4">
              <Button size="sm" variant="ghost" icon={Trash2} className="text-rose-600 hover:bg-rose-50 hover:text-rose-700" onClick={() => setDel({ reason: "", confirm: "" })}>
                Eliminar jornada
              </Button>
            </div>
          )}
          {del && (
            <div className="rounded-2xl bg-rose-50 p-4 ring-1 ring-rose-100">
              <div className="flex items-start gap-2 text-sm font-semibold text-rose-800"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> Eliminar definitivamente esta jornada</div>
              <p className="mt-1 text-xs text-rose-800/80">
                Se borrarán la jornada del {d.day.workDate} de {d.employeeName}, sus {d.events.length} movimiento(s), almuerzos, salidas e incidencias. Se guardará una copia completa en Auditoría con tu usuario, la fecha y el motivo. Esta acción no se puede deshacer.
              </p>
              <label className="mt-3 block"><span className="label">Motivo de la eliminación (obligatorio, mínimo 10 caracteres)</span><textarea className="input min-h-[70px]" value={del.reason} onChange={(e) => setDel({ ...del, reason: e.target.value })} maxLength={500} placeholder="Ej.: Marcación de prueba durante la configuración del sistema" /></label>
              <label className="mt-3 block"><span className="label">Escribe ELIMINAR para confirmar</span><input className="input" value={del.confirm} onChange={(e) => setDel({ ...del, confirm: e.target.value })} /></label>
              <div className="mt-3 flex justify-end gap-2">
                <Button size="sm" variant="secondary" onClick={() => setDel(null)}>Cancelar</Button>
                <Button size="sm" variant="danger" icon={Trash2} loading={loading} disabled={del.reason.trim().length < 10 || del.confirm.trim().toUpperCase() !== "ELIMINAR"}
                  onClick={async () => {
                    const ok = await run(() => apiFetch("/api/admin/attendance/delete", { body: { dayId: d.day.id, reason: del.reason } }), "Jornada eliminada y registrada en Auditoría");
                    if (ok !== undefined) { setDel(null); onChanged?.(); onClose(); }
                  }}>
                  Eliminar definitivamente
                </Button>
              </div>
            </div>
          )}

          {d.corrections.length > 0 && (
            <div>
              <h4 className="mb-2 flex items-center gap-1.5 text-sm font-semibold"><History className="h-4 w-4" /> Solicitudes de corrección</h4>
              <ul className="space-y-1.5 text-sm">
                {d.corrections.map((c) => (
                  <li key={c.id} className="flex justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2">
                    <span>{EVENT_LABEL[c.eventType as keyof typeof EVENT_LABEL]} → {t(c.requestedAt)} · <span className="text-ink-soft">{c.reason}</span></span>
                    <span className="shrink-0 text-xs font-medium">{CSTATUS[c.status]}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
