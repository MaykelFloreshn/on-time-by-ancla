"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, KeyRound, UserX, UserCheck, Unlock, Plus, Trash2, CalendarPlus } from "lucide-react";
import { apiFetch, Button, Modal, useAction } from "@/components/client";
import { EmployeeFormModal, TempPasswordModal, type EmployeeValues } from "@/components/employee-form";
import type { EmployeeFormOptions } from "@/lib/employee-options";

export function EmployeeActions({ employeeId, active, locked, isSelf, canReset, options, initial }: { employeeId: string; active: boolean; locked: boolean; isSelf: boolean; canReset: boolean; options: EmployeeFormOptions; initial: Partial<EmployeeValues> }) {
  const router = useRouter();
  const { run, loading } = useAction();
  const [edit, setEdit] = useState(false);
  const [creds, setCreds] = useState<{ username: string; temporaryPassword: string } | null>(null);
  const [confirm, setConfirm] = useState<null | "deactivate" | "reset">(null);
  const status = async (action: string, msg: string) => { if (await run(() => apiFetch(`/api/admin/employees/${employeeId}/status`, { body: { action } }), msg)) { setConfirm(null); router.refresh(); } };
  return (
    <>
      <Button variant="secondary" icon={Pencil} onClick={() => setEdit(true)}>Editar</Button>
      {!isSelf && canReset && <Button variant="secondary" icon={KeyRound} onClick={() => setConfirm("reset")}>Restablecer contraseña</Button>}
      {!isSelf && locked && <Button variant="secondary" icon={Unlock} loading={loading} onClick={() => status("unlock", "Cuenta desbloqueada")}>Desbloquear</Button>}
      {!isSelf && (active ? <Button variant="ghost" icon={UserX} onClick={() => setConfirm("deactivate")}>Desactivar</Button> : <Button variant="success" icon={UserCheck} loading={loading} onClick={() => status("activate", "Colaborador reactivado")}>Reactivar</Button>)}
      {edit && <EmployeeFormModal open onClose={() => setEdit(false)} options={options} initial={initial} employeeId={employeeId} />}
      <Modal open={confirm === "deactivate"} onClose={() => setConfirm(null)} size="sm" title="¿Desactivar colaborador?" footer={<><Button variant="secondary" onClick={() => setConfirm(null)}>Cancelar</Button><Button variant="danger" loading={loading} onClick={() => status("deactivate", "Colaborador desactivado")}>Desactivar</Button></>}>
        <p className="text-sm text-ink-soft">No podrá iniciar sesión ni marcar asistencia. Su historial se conserva íntegro y puede reactivarse en cualquier momento.</p>
      </Modal>
      <Modal open={confirm === "reset"} onClose={() => setConfirm(null)} size="sm" title="¿Restablecer contraseña?" footer={<><Button variant="secondary" onClick={() => setConfirm(null)}>Cancelar</Button><Button loading={loading} onClick={async () => { const r = await run(() => apiFetch<{ username: string; temporaryPassword: string }>(`/api/admin/employees/${employeeId}/reset-password`, { method: "POST" })); if (r) { setConfirm(null); setCreds(r); } }}>Generar contraseña temporal</Button></>}>
        <p className="text-sm text-ink-soft">Se generará una contraseña temporal, se cerrarán sus sesiones abiertas y deberá cambiarla al ingresar.</p>
      </Modal>
      <TempPasswordModal data={creds} onClose={() => setCreds(null)} />
    </>
  );
}

export function LunchExceptions({ employeeId, canEdit, items }: { employeeId: string; canEdit: boolean; items: { id: string; startDate: string; endDate: string; minutes: number; reason: string }[] }) {
  const router = useRouter();
  const { run, loading } = useAction();
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Tegucigalpa" });
  const [f, setF] = useState<null | { startDate: string; endDate: string; minutes: string; reason: string }>(null);
  return (
    <div className="px-6 pb-6">
      {items.length ? (
        <ul className="mb-3 space-y-2">
          {items.map((x) => (
            <li key={x.id} className="flex items-start gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm">
              <div className="flex-1"><div className="font-medium">{x.minutes} min · {x.startDate}{x.endDate !== x.startDate && ` → ${x.endDate}`}</div><div className="text-xs text-ink-soft">{x.reason}</div></div>
              {canEdit && <button className="text-ink-faint hover:text-rose-600" aria-label="Eliminar" onClick={async () => { if (await run(() => apiFetch(`/api/admin/employees/${employeeId}/lunch-exceptions`, { method: "DELETE", body: { exceptionId: x.id } }), "Excepción eliminada")) router.refresh(); }}><Trash2 className="h-4 w-4" /></button>}
            </li>
          ))}
        </ul>
      ) : <p className="mb-3 text-sm text-ink-soft">Sin excepciones vigentes.</p>}
      {canEdit && !f && <Button size="sm" variant="secondary" icon={Plus} onClick={() => setF({ startDate: today, endDate: today, minutes: "90", reason: "" })}>Agregar excepción</Button>}
      {f && (
        <div className="grid gap-2 rounded-xl bg-brand-50/50 p-3">
          <div className="grid grid-cols-2 gap-2"><input type="date" className="input" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} /><input type="date" className="input" value={f.endDate} onChange={(e) => setF({ ...f, endDate: e.target.value })} /></div>
          <input type="number" className="input" value={f.minutes} onChange={(e) => setF({ ...f, minutes: e.target.value })} placeholder="Minutos permitidos" />
          <input className="input" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} placeholder="Motivo de la autorización" />
          <div className="flex justify-end gap-2"><Button size="sm" variant="secondary" onClick={() => setF(null)}>Cancelar</Button><Button size="sm" loading={loading} onClick={async () => { if (await run(() => apiFetch(`/api/admin/employees/${employeeId}/lunch-exceptions`, { body: { ...f, minutes: Number(f.minutes) } }), "Excepción registrada")) { setF(null); router.refresh(); } }}>Guardar</Button></div>
        </div>
      )}
    </div>
  );
}

export function ManualDay({ employeeId, defaultMode }: { employeeId: string; defaultMode: string }) {
  const router = useRouter();
  const { run, loading } = useAction();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ workDate: new Date().toLocaleDateString("en-CA", { timeZone: "America/Tegucigalpa" }), workMode: defaultMode, clockInTime: "08:00", reason: "" });
  return (
    <>
      <Button size="sm" variant="secondary" icon={CalendarPlus} onClick={() => setOpen(true)}>Registrar jornada omitida</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Registrar jornada omitida" subtitle="Para cuando el colaborador no marcó su entrada. Luego agrega los demás movimientos desde el detalle." footer={<><Button variant="secondary" onClick={() => setOpen(false)}>Cancelar</Button><Button loading={loading} disabled={f.reason.trim().length < 5} onClick={async () => { if (await run(() => apiFetch("/api/admin/attendance/manual-day", { body: { employeeId, ...f } }), "Jornada registrada como corrección")) { setOpen(false); router.refresh(); } }}>Registrar</Button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block"><span className="label">Fecha</span><input type="date" className="input" value={f.workDate} onChange={(e) => setF({ ...f, workDate: e.target.value })} /></label>
          <label className="block"><span className="label">Hora de entrada</span><input type="time" className="input" value={f.clockInTime} onChange={(e) => setF({ ...f, clockInTime: e.target.value })} /></label>
          <label className="block"><span className="label">Modalidad</span><select className="input" value={f.workMode} onChange={(e) => setF({ ...f, workMode: e.target.value })}><option value="PRESENCIAL">Presencial</option><option value="REMOTO">Remoto</option><option value="EXTERNO">Externo</option></select></label>
          <label className="block sm:col-span-2"><span className="label">Motivo (obligatorio)</span><textarea className="input" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></label>
        </div>
      </Modal>
    </>
  );
}
