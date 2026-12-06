"use client";
import clsx from "clsx";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Building, Image as ImageIcon, MapPin, ListChecks, ShieldCheck, SlidersHorizontal, Plus, Pencil, Upload, Mail } from "lucide-react";
import { apiFetch, Button, Modal, useAction } from "@/components/client";
import { Badge, Card, CardHeader } from "@/components/ui";
import { Brand } from "@/components/brand";

type S = Record<string, string | number | boolean | null> & { logoFileId: string | null };
type Fence = { id: string; name: string; latitude: number; longitude: number; radiusMeters: number; active: boolean };
type LT = { id: string; code: string; name: string; description: string | null; approvalLevels: string[]; requiresTime: boolean; requiresAttachment: boolean; justifiesAbsence: boolean; grantsWorkMode: string | null; active: boolean };
type Data = { s: S; fences: Fence[]; types: LT[]; matrix: { key: string; name: string; perms: string[] }[]; perms: { key: string; description: string }[]; email: boolean };
const LEVELS = [["SUPERVISOR", "Supervisor"], ["HR", "RR. HH."], ["MANAGEMENT", "Gerencia"]] as const;

export function SettingsEditor({ data }: { data: Data }) {
  const router = useRouter();
  const { run, loading } = useAction();
  const [s, setS] = useState(data.s);
  const [fence, setFence] = useState<null | Partial<Fence>>(null);
  const [lt, setLt] = useState<null | Partial<LT>>(null);
  const num = (k: string) => Number(s[k]);
  const field = (k: string, label: string, hint?: string, min = 0, max = 720) => (
    <label className="block"><span className="label">{label}</span><input type="number" min={min} max={max} className="input" value={String(s[k] ?? "")} onChange={(e) => setS({ ...s, [k]: e.target.value })} />{hint && <span className="mt-1 block text-xs text-ink-faint">{hint}</span>}</label>
  );
  async function saveSettings() {
    const body = {
      companyName: s.companyName, productName: s.productName, defaultLunchMinutes: num("defaultLunchMinutes"), lunchWarningMinutes: num("lunchWarningMinutes"),
      presencialLocationPolicy: s.presencialLocationPolicy, personalBreakNeedsApproval: !!s.personalBreakNeedsApproval, entryPendingAlertMinutes: num("entryPendingAlertMinutes"),
      unclosedDayAlertMinutes: num("unclosedDayAlertMinutes"), autoFlagOpenDayHours: num("autoFlagOpenDayHours"), sessionHours: num("sessionHours"),
      persistentSessionDays: num("persistentSessionDays"), maxLoginAttempts: num("maxLoginAttempts"), lockMinutes: num("lockMinutes"),
    };
    if (await run(() => apiFetch("/api/admin/settings", { method: "PATCH", body }), "Configuración guardada")) router.refresh();
  }
  async function uploadLogo(file: File) {
    const fd = new FormData();
    fd.append("file", file);
    if (await run(() => apiFetch("/api/admin/settings/logo", { form: fd }), "Logotipo actualizado")) window.location.reload();
  }
  return (
    <div className="space-y-6">
      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="Identidad" icon={Building} />
          <div className="grid gap-4 px-6 pb-6">
            <label className="block"><span className="label">Razón social</span><input className="input" value={String(s.companyName)} onChange={(e) => setS({ ...s, companyName: e.target.value })} /></label>
            <label className="block"><span className="label">Nombre del producto</span><input className="input" value={String(s.productName)} onChange={(e) => setS({ ...s, productName: e.target.value })} /></label>
            <div className="text-xs text-ink-soft">Zona horaria oficial: <b>{String(s.timezone)}</b> (todas las marcaciones usan la hora del servidor).</div>
          </div>
        </Card>
        <Card>
          <CardHeader title="Logotipo" icon={ImageIcon} subtitle="PNG, JPG o WEBP, máximo 2 MB. Se muestra en la navegación y en el acceso." />
          <div className="flex flex-wrap items-center gap-4 px-6 pb-6">
            <div className="grid h-20 min-w-[200px] place-items-center rounded-2xl bg-navy px-5">
              <Brand logoUrl={s.logoFileId ? "/api/files/public/logo" : null} light />
            </div>
            <div className="flex flex-col gap-2">
              <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-white px-4 text-sm font-medium shadow-sm ring-1 ring-slate-200 hover:bg-slate-50"><Upload className="h-4 w-4" /> Subir logotipo<input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && uploadLogo(e.target.files[0])} /></label>
              {s.logoFileId && <Button size="sm" variant="ghost" onClick={async () => { if (await run(() => apiFetch("/api/admin/settings/logo", { method: "DELETE" }), "Se restauró el logotipo predeterminado")) window.location.reload(); }}>Restaurar predeterminado</Button>}
            </div>
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader title="Políticas de asistencia y seguridad" icon={SlidersHorizontal} action={<Button loading={loading} onClick={saveSettings}>Guardar cambios</Button>} />
        <div className="grid gap-5 px-6 pb-6 md:grid-cols-2 xl:grid-cols-4">
          {field("defaultLunchMinutes", "Almuerzo general (min)", "Valor base si no hay duración por horario/departamento/colaborador.", 0, 240)}
          {field("lunchWarningMinutes", "Aviso antes de exceder (min)", undefined, 0, 120)}
          {field("entryPendingAlertMinutes", "Alerta de entrada pendiente (min)", "Después de la hora de entrada.")}
          {field("unclosedDayAlertMinutes", "Alerta de jornada sin cerrar (min)", "Después de la hora de salida.")}
          {field("autoFlagOpenDayHours", "Marcar jornada incompleta tras (h)", "Horas desde la entrada sin salida.", 8, 72)}
          <label className="block"><span className="label">Política de ubicación presencial</span>
            <select className="input" value={String(s.presencialLocationPolicy)} onChange={(e) => setS({ ...s, presencialLocationPolicy: e.target.value })}>
              <option value="INCIDENT">Registrar y generar incidencia</option><option value="BLOCK">Impedir la marcación</option><option value="ALLOW">Registrar sin validar</option>
            </select>
            <span className="mt-1 block text-xs text-ink-faint">Si no se valida la geocerca de la oficina.</span>
          </label>
          <label className="flex items-start gap-2 pt-7 text-sm"><input type="checkbox" className="mt-0.5 rounded text-brand" checked={!!s.personalBreakNeedsApproval} onChange={(e) => setS({ ...s, personalBreakNeedsApproval: e.target.checked })} /> Las salidas temporales personales requieren revisión del supervisor</label>
          <div />
          {field("sessionHours", "Duración de sesión (h)", undefined, 1, 72)}
          {field("persistentSessionDays", "Sesión recordada (días)", "“Mantener sesión en este dispositivo”.", 1, 90)}
          {field("maxLoginAttempts", "Intentos antes de bloquear", undefined, 3, 20)}
          {field("lockMinutes", "Minutos de bloqueo", undefined, 1, 1440)}
        </div>
      </Card>

      <Card>
        <CardHeader title="Geocercas de oficina" icon={MapPin} subtitle="Para validar marcaciones presenciales. Si no hay geocercas activas, no se valida ubicación." action={<Button size="sm" variant="secondary" icon={Plus} onClick={() => setFence({ name: "", latitude: 14.0723, longitude: -87.1921, radiusMeters: 150, active: true })}>Agregar</Button>} />
        <ul className="divide-y divide-slate-100">
          {data.fences.map((f) => (
            <li key={f.id} className="flex items-center gap-3 px-6 py-3 text-sm">
              <MapPin className="h-4 w-4 text-ink-soft" />
              <div className="flex-1"><div className="font-medium">{f.name} {!f.active && <Badge>Inactiva</Badge>}</div><div className="text-xs text-ink-soft tabular-nums">{f.latitude.toFixed(5)}, {f.longitude.toFixed(5)} · radio {f.radiusMeters} m</div></div>
              <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setFence(f)}>Editar</Button>
            </li>
          ))}
          {!data.fences.length && <li className="px-6 py-4 text-sm text-ink-soft">Sin geocercas configuradas.</li>}
        </ul>
      </Card>

      <Card>
        <CardHeader title="Tipos de solicitud" icon={ListChecks} subtitle="Flujo de aprobación configurable por tipo." action={<Button size="sm" variant="secondary" icon={Plus} onClick={() => setLt({ code: "", name: "", approvalLevels: ["SUPERVISOR", "HR"], requiresTime: false, requiresAttachment: false, justifiesAbsence: true, grantsWorkMode: null, active: true })}>Agregar</Button>} />
        <div className="overflow-x-auto">
          <table className="table-base">
            <thead><tr><th>Tipo</th><th>Aprobación</th><th>Requiere</th><th>Efecto</th><th /></tr></thead>
            <tbody>
              {data.types.map((t) => (
                <tr key={t.id} className={clsx(!t.active && "opacity-50")}>
                  <td><div className="font-medium">{t.name}</div><div className="font-mono text-[11px] text-ink-faint">{t.code}</div></td>
                  <td className="text-ink-soft">{t.approvalLevels.map((l) => LEVELS.find((x) => x[0] === l)?.[1]).join(" → ")}</td>
                  <td className="text-ink-soft">{[t.requiresTime && "Horario", t.requiresAttachment && "Adjunto"].filter(Boolean).join(", ") || "—"}</td>
                  <td className="text-ink-soft">{t.grantsWorkMode ? `Habilita ${t.grantsWorkMode.toLowerCase()}` : t.justifiesAbsence ? "Justifica ausencia" : "—"}</td>
                  <td className="text-right"><Button size="sm" variant="ghost" icon={Pencil} onClick={() => setLt(t)}>Editar</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <CardHeader title="Roles y permisos" icon={ShieldCheck} subtitle="Se aplican en el servidor. El Superadministrador conserva siempre todos los permisos." />
        <div className="overflow-x-auto">
          <table className="table-base">
            <thead><tr><th>Permiso</th>{data.matrix.map((r) => <th key={r.key} className="text-center">{r.name}</th>)}</tr></thead>
            <tbody>
              {data.perms.map((p) => (
                <tr key={p.key}>
                  <td><div className="text-[13px] font-medium">{p.description}</div><div className="font-mono text-[11px] text-ink-faint">{p.key}</div></td>
                  {data.matrix.map((r) => {
                    const locked = r.key === "SUPERADMIN" || ["users.assign_privileged_roles", "settings.manage", "attendance.delete"].includes(p.key);
                    const on = r.perms.includes(p.key);
                    return (
                      <td key={r.key} className="text-center">
                        <input type="checkbox" aria-label={`${r.name}: ${p.description}`} className="h-4 w-4 rounded text-brand disabled:opacity-40" checked={on} disabled={locked}
                          onChange={async (e) => { if (await run(() => apiFetch("/api/admin/roles", { method: "PATCH", body: { roleKey: r.key, permission: p.key, granted: e.target.checked } }), "Permiso actualizado")) router.refresh(); }} />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <CardHeader title="Correo electrónico" icon={Mail} subtitle={data.email ? "SMTP configurado: se envían notificaciones por correo y enlaces de recuperación." : "SMTP no configurado: las notificaciones por correo y la recuperación por enlace están deshabilitadas (no se simulan). Configura las variables SMTP_* en Railway."} />
      </Card>

      <Modal open={!!fence} onClose={() => setFence(null)} title={fence?.id ? "Editar geocerca" : "Nueva geocerca"} footer={<><Button variant="secondary" onClick={() => setFence(null)}>Cancelar</Button><Button loading={loading} onClick={async () => { const f = fence!; if (await run(() => apiFetch("/api/admin/geofences", { method: f.id ? "PATCH" : "POST", body: { ...(f.id && { id: f.id }), name: f.name, latitude: Number(f.latitude), longitude: Number(f.longitude), radiusMeters: Number(f.radiusMeters), active: f.active } }), "Geocerca guardada")) { setFence(null); router.refresh(); } }}>Guardar</Button></>}>
        {fence && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block sm:col-span-2"><span className="label">Nombre</span><input className="input" value={fence.name ?? ""} onChange={(e) => setFence({ ...fence, name: e.target.value })} placeholder="Oficina central Tegucigalpa" /></label>
            <label className="block"><span className="label">Latitud</span><input type="number" step="0.000001" className="input" value={fence.latitude ?? ""} onChange={(e) => setFence({ ...fence, latitude: Number(e.target.value) })} /></label>
            <label className="block"><span className="label">Longitud</span><input type="number" step="0.000001" className="input" value={fence.longitude ?? ""} onChange={(e) => setFence({ ...fence, longitude: Number(e.target.value) })} /></label>
            <label className="block"><span className="label">Radio (metros)</span><input type="number" min={20} max={5000} className="input" value={fence.radiusMeters ?? 150} onChange={(e) => setFence({ ...fence, radiusMeters: Number(e.target.value) })} /></label>
            <label className="flex items-center gap-2 pt-7 text-sm"><input type="checkbox" className="rounded text-brand" checked={fence.active ?? true} onChange={(e) => setFence({ ...fence, active: e.target.checked })} /> Activa</label>
            <Button size="sm" variant="secondary" className="sm:col-span-2" onClick={() => navigator.geolocation?.getCurrentPosition((p) => setFence((f) => ({ ...f!, latitude: +p.coords.latitude.toFixed(6), longitude: +p.coords.longitude.toFixed(6) })))}>Usar mi ubicación actual</Button>
          </div>
        )}
      </Modal>

      <Modal open={!!lt} onClose={() => setLt(null)} title={lt?.id ? "Editar tipo de solicitud" : "Nuevo tipo de solicitud"} footer={<><Button variant="secondary" onClick={() => setLt(null)}>Cancelar</Button><Button loading={loading} onClick={async () => { const t = lt!; if (await run(() => apiFetch("/api/admin/leave-types", { method: t.id ? "PATCH" : "POST", body: { ...(t.id && { id: t.id }), code: t.code, name: t.name, description: t.description || null, approvalLevels: t.approvalLevels, requiresTime: t.requiresTime, requiresAttachment: t.requiresAttachment, justifiesAbsence: t.justifiesAbsence, grantsWorkMode: t.grantsWorkMode || null, active: t.active } }), "Tipo de solicitud guardado")) { setLt(null); router.refresh(); } }}>Guardar</Button></>}>
        {lt && (
          <div className="grid gap-3">
            <div className="grid grid-cols-2 gap-3">
              <label className="block"><span className="label">Código</span><input className="input font-mono uppercase" value={lt.code ?? ""} disabled={!!lt.id} onChange={(e) => setLt({ ...lt, code: e.target.value.toUpperCase() })} /></label>
              <label className="block"><span className="label">Nombre</span><input className="input" value={lt.name ?? ""} onChange={(e) => setLt({ ...lt, name: e.target.value })} /></label>
            </div>
            <div><span className="label">Niveles de aprobación (en orden)</span>
              <div className="flex gap-2">{LEVELS.map(([k, l]) => <label key={k} className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm ring-1 ring-slate-200"><input type="checkbox" className="rounded text-brand" checked={lt.approvalLevels?.includes(k)} onChange={(e) => setLt({ ...lt, approvalLevels: LEVELS.map((x) => x[0]).filter((x) => (x === k ? e.target.checked : lt.approvalLevels?.includes(x))) })} />{l}</label>)}</div>
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" className="rounded text-brand" checked={!!lt.requiresTime} onChange={(e) => setLt({ ...lt, requiresTime: e.target.checked })} /> Requiere horario</label>
              <label className="flex items-center gap-2"><input type="checkbox" className="rounded text-brand" checked={!!lt.requiresAttachment} onChange={(e) => setLt({ ...lt, requiresAttachment: e.target.checked })} /> Requiere adjunto</label>
              <label className="flex items-center gap-2"><input type="checkbox" className="rounded text-brand" checked={!!lt.justifiesAbsence} onChange={(e) => setLt({ ...lt, justifiesAbsence: e.target.checked })} /> Justifica ausencia</label>
              <label className="flex items-center gap-2"><input type="checkbox" className="rounded text-brand" checked={lt.active ?? true} onChange={(e) => setLt({ ...lt, active: e.target.checked })} /> Activo</label>
            </div>
            <label className="block"><span className="label">Al aprobarse habilita la modalidad</span><select className="input" value={lt.grantsWorkMode ?? ""} onChange={(e) => setLt({ ...lt, grantsWorkMode: e.target.value || null })}><option value="">Ninguna</option><option value="REMOTO">Remoto</option><option value="EXTERNO">Externo</option><option value="PRESENCIAL">Presencial</option></select></label>
          </div>
        )}
      </Modal>
    </div>
  );
}
