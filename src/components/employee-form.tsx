"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, KeyRound } from "lucide-react";
import { apiFetch, Button, Modal, useAction, useToast } from "./client";
import type { EmployeeFormOptions } from "@/lib/employee-options";

export type EmployeeValues = {
  fullName: string; email: string; username: string; employeeCode: string; phone: string; departmentId: string; positionId: string; supervisorId: string;
  hireDate: string; workdayType: string; workMode: string; allowedModes: string[]; lunchMinutesOverride: string; roleKey: string; workGroupIds: string[];
};
const MODES = [["PRESENCIAL", "Presencial"], ["REMOTO", "Remoto"], ["EXTERNO", "Externo"]];

export function TempPasswordModal({ data, onClose }: { data: { username: string; temporaryPassword: string } | null; onClose: () => void }) {
  const toast = useToast();
  return (
    <Modal open={!!data} onClose={onClose} title="Credenciales iniciales" size="sm" footer={<Button onClick={onClose}>Listo</Button>}>
      {data && (
        <div className="space-y-3 text-sm">
          <p className="text-ink-soft">Entrega estas credenciales al colaborador por un medio seguro. La contraseña temporal <b className="text-ink">solo se muestra una vez</b> y deberá cambiarla en su primer ingreso.</p>
          <div className="rounded-xl bg-slate-50 p-4 font-mono">
            <div>Usuario: <b>{data.username}</b></div>
            <div className="mt-1">Contraseña: <b>{data.temporaryPassword}</b></div>
          </div>
          <Button size="sm" variant="secondary" icon={Copy} onClick={() => { navigator.clipboard?.writeText(`Usuario: ${data.username}\nContraseña temporal: ${data.temporaryPassword}`); toast({ tone: "success", title: "Copiado" }); }}>Copiar</Button>
        </div>
      )}
    </Modal>
  );
}

export function EmployeeFormModal({ open, onClose, options, initial, employeeId }: { open: boolean; onClose: () => void; options: EmployeeFormOptions; initial?: Partial<EmployeeValues>; employeeId?: string }) {
  const router = useRouter();
  const { run, loading } = useAction();
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Tegucigalpa" });
  const [v, setV] = useState<EmployeeValues>({
    fullName: "", email: "", username: "", employeeCode: "", phone: "", departmentId: "", positionId: "", supervisorId: "", hireDate: today,
    workdayType: "TIEMPO_COMPLETO", workMode: "PRESENCIAL", allowedModes: ["PRESENCIAL"], lunchMinutesOverride: "", roleKey: "COLABORADOR", workGroupIds: [], ...initial,
  });
  const [creds, setCreds] = useState<{ username: string; temporaryPassword: string } | null>(null);
  const set = <K extends keyof EmployeeValues>(k: K, val: EmployeeValues[K]) => setV((x) => ({ ...x, [k]: val }));
  const positions = options.positions.filter((p) => !v.departmentId || p.departmentId === v.departmentId || !p.departmentId);

  async function save() {
    const body = {
      ...v,
      phone: v.phone || null,
      departmentId: v.departmentId || null,
      positionId: v.positionId || null,
      supervisorId: v.supervisorId || null,
      lunchMinutesOverride: v.lunchMinutesOverride === "" ? null : Number(v.lunchMinutesOverride),
      allowedModes: Array.from(new Set([...v.allowedModes, v.workMode])),
    };
    const r = await run(() => apiFetch<{ username?: string; temporaryPassword?: string }>(employeeId ? `/api/admin/employees/${employeeId}` : "/api/admin/employees", { method: employeeId ? "PATCH" : "POST", body }), employeeId ? "Colaborador actualizado" : "Colaborador creado");
    if (r) {
      if (r.temporaryPassword) setCreds({ username: r.username!, temporaryPassword: r.temporaryPassword });
      else onClose();
      router.refresh();
    }
  }
  return (
    <>
      <Modal open={open && !creds} onClose={onClose} size="xl" title={employeeId ? "Editar colaborador" : "Nuevo colaborador"} subtitle={employeeId ? undefined : "Se generará una contraseña temporal segura."} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={loading} onClick={save}>{employeeId ? "Guardar cambios" : "Crear colaborador"}</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="block sm:col-span-2"><span className="label">Nombre completo *</span><input className="input" value={v.fullName} onChange={(e) => set("fullName", e.target.value)} /></label>
          <label className="block"><span className="label">Código *</span><input className="input" value={v.employeeCode} onChange={(e) => set("employeeCode", e.target.value)} placeholder="ANC-0001" /></label>
          <label className="block"><span className="label">Correo *</span><input className="input" type="email" value={v.email} onChange={(e) => set("email", e.target.value)} /></label>
          <label className="block"><span className="label">Usuario *</span><input className="input" value={v.username} onChange={(e) => set("username", e.target.value.toLowerCase())} placeholder="nombre.apellido" /></label>
          <label className="block"><span className="label">Teléfono</span><input className="input" value={v.phone} onChange={(e) => set("phone", e.target.value)} /></label>
          <label className="block"><span className="label">Departamento</span><select className="input" value={v.departmentId} onChange={(e) => set("departmentId", e.target.value)}><option value="">—</option>{options.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
          <label className="block"><span className="label">Cargo</span><select className="input" value={v.positionId} onChange={(e) => set("positionId", e.target.value)}><option value="">—</option>{positions.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
          <label className="block"><span className="label">Supervisor</span><select className="input" value={v.supervisorId} onChange={(e) => set("supervisorId", e.target.value)}><option value="">Sin supervisor</option>{options.supervisors.filter((s) => s.id !== employeeId).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
          <label className="block"><span className="label">Fecha de contratación *</span><input type="date" className="input" value={v.hireDate} onChange={(e) => set("hireDate", e.target.value)} /></label>
          <label className="block"><span className="label">Tipo de jornada</span><select className="input" value={v.workdayType} onChange={(e) => set("workdayType", e.target.value)}><option value="TIEMPO_COMPLETO">Tiempo completo</option><option value="MEDIO_TIEMPO">Medio tiempo</option><option value="POR_TURNOS">Por turnos</option><option value="ESPECIAL">Especial</option></select></label>
          <label className="block"><span className="label">Rol de acceso</span><select className="input" value={v.roleKey} onChange={(e) => set("roleKey", e.target.value)}>{options.roles.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}</select></label>
          <label className="block"><span className="label">Modalidad asignada</span><select className="input" value={v.workMode} onChange={(e) => set("workMode", e.target.value)}>{MODES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <div className="sm:col-span-2">
            <span className="label">Modalidades permitidas sin autorización adicional</span>
            <div className="flex flex-wrap gap-2">
              {MODES.map(([k, l]) => (
                <label key={k} className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm ring-1 ring-slate-200">
                  <input type="checkbox" className="rounded text-brand" checked={v.allowedModes.includes(k) || v.workMode === k} disabled={v.workMode === k} onChange={(e) => set("allowedModes", e.target.checked ? [...v.allowedModes, k] : v.allowedModes.filter((x) => x !== k))} />{l}
                </label>
              ))}
            </div>
          </div>
          <label className="block"><span className="label">Almuerzo individual (min)</span><input type="number" min={0} max={240} className="input" value={v.lunchMinutesOverride} onChange={(e) => set("lunchMinutesOverride", e.target.value)} placeholder="Usar el del departamento/horario" /></label>
          {options.workGroups.length > 0 && (
            <div className="sm:col-span-2 lg:col-span-3">
              <span className="label">Grupos de trabajo</span>
              <div className="flex flex-wrap gap-2">
                {options.workGroups.map((g) => (
                  <label key={g.id} className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm ring-1 ring-slate-200">
                    <input type="checkbox" className="rounded text-brand" checked={v.workGroupIds.includes(g.id)} onChange={(e) => set("workGroupIds", e.target.checked ? [...v.workGroupIds, g.id] : v.workGroupIds.filter((x) => x !== g.id))} />{g.name}
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>
      </Modal>
      <TempPasswordModal data={creds} onClose={() => { setCreds(null); onClose(); }} />
    </>
  );
}

export function NewEmployeeButton({ options }: { options: EmployeeFormOptions }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)} icon={KeyRound}>Nuevo colaborador</Button>
      {open && <EmployeeFormModal open onClose={() => setOpen(false)} options={options} />}
    </>
  );
}
