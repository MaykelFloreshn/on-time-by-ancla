"use client";
import clsx from "clsx";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, Plus, Pencil, Users, Coffee } from "lucide-react";
import { apiFetch, Button, Modal, useAction } from "@/components/client";
import { Badge } from "@/components/ui";

type D = { d: { id: string; name: string; description: string | null; lunchMinutes: number | null; active: boolean }; n: number };
type P = { p: { id: string; name: string; departmentId: string | null; active: boolean }; n: number };

export function DepartmentsBoard({ deps, positions }: { deps: D[]; positions: P[] }) {
  const router = useRouter();
  const { run, loading } = useAction();
  const [dep, setDep] = useState<null | { id?: string; name: string; description: string; lunchMinutes: string; active: boolean }>(null);
  const [pos, setPos] = useState<null | { id?: string; name: string; departmentId: string; active: boolean }>(null);
  async function saveDep() {
    const body = { ...(dep!.id && { id: dep!.id }), name: dep!.name, description: dep!.description || null, lunchMinutes: dep!.lunchMinutes === "" ? null : Number(dep!.lunchMinutes), active: dep!.active };
    if (await run(() => apiFetch("/api/admin/departments", { method: dep!.id ? "PATCH" : "POST", body }), "Departamento guardado")) { setDep(null); router.refresh(); }
  }
  async function savePos() {
    const body = { ...(pos!.id && { id: pos!.id }), name: pos!.name, departmentId: pos!.departmentId || null, active: pos!.active };
    if (await run(() => apiFetch("/api/admin/positions", { method: pos!.id ? "PATCH" : "POST", body }), "Cargo guardado")) { setPos(null); router.refresh(); }
  }
  return (
    <>
      <div className="mb-4 flex gap-2">
        <Button icon={Plus} onClick={() => setDep({ name: "", description: "", lunchMinutes: "", active: true })}>Nuevo departamento</Button>
        <Button variant="secondary" icon={Plus} onClick={() => setPos({ name: "", departmentId: "", active: true })}>Nuevo cargo</Button>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {deps.map(({ d, n }) => (
          <div key={d.id} className={clsx("card p-5", !d.active && "opacity-60")}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3"><div className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand"><Building2 className="h-5 w-5" /></div><div><div className="font-semibold">{d.name}</div><div className="text-xs text-ink-soft">{d.description ?? "Sin descripción"}</div></div></div>
              <button onClick={() => setDep({ id: d.id, name: d.name, description: d.description ?? "", lunchMinutes: d.lunchMinutes?.toString() ?? "", active: d.active })} className="rounded-lg p-1.5 text-ink-faint hover:bg-slate-100 hover:text-ink" aria-label="Editar"><Pencil className="h-4 w-4" /></button>
            </div>
            <div className="mt-4 flex flex-wrap gap-2 text-xs">
              <Badge tone="slate"><Users className="h-3 w-3" /> {n} colaboradores</Badge>
              <Badge tone={d.lunchMinutes != null ? "amber" : "slate"}><Coffee className="h-3 w-3" /> {d.lunchMinutes != null ? `Almuerzo ${d.lunchMinutes} min` : "Almuerzo según horario"}</Badge>
              {!d.active && <Badge tone="red">Inactivo</Badge>}
            </div>
            <div className="mt-4 border-t border-slate-100 pt-3">
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-soft">Cargos</div>
              <div className="flex flex-wrap gap-1.5">
                {positions.filter((p) => p.p.departmentId === d.id).map(({ p, n: pn }) => (
                  <button key={p.id} onClick={() => setPos({ id: p.id, name: p.name, departmentId: p.departmentId ?? "", active: p.active })} className={clsx("rounded-lg bg-slate-50 px-2.5 py-1 text-xs ring-1 ring-slate-100 hover:bg-slate-100", !p.active && "line-through opacity-60")}>{p.name} <span className="text-ink-faint">{pn}</span></button>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
      {positions.some((p) => !p.p.departmentId) && (
        <div className="card mt-4 p-5"><div className="mb-2 text-sm font-semibold">Cargos generales</div><div className="flex flex-wrap gap-1.5">{positions.filter((p) => !p.p.departmentId).map(({ p }) => <button key={p.id} onClick={() => setPos({ id: p.id, name: p.name, departmentId: "", active: p.active })} className="rounded-lg bg-slate-50 px-2.5 py-1 text-xs ring-1 ring-slate-100">{p.name}</button>)}</div></div>
      )}
      <Modal open={!!dep} onClose={() => setDep(null)} title={dep?.id ? "Editar departamento" : "Nuevo departamento"} footer={<><Button variant="secondary" onClick={() => setDep(null)}>Cancelar</Button><Button loading={loading} onClick={saveDep}>Guardar</Button></>}>
        {dep && (
          <div className="grid gap-3">
            <label className="block"><span className="label">Nombre</span><input className="input" value={dep.name} onChange={(e) => setDep({ ...dep, name: e.target.value })} /></label>
            <label className="block"><span className="label">Descripción</span><input className="input" value={dep.description} onChange={(e) => setDep({ ...dep, description: e.target.value })} /></label>
            <label className="block"><span className="label">Duración de almuerzo del departamento (min)</span><input type="number" min={0} max={240} className="input" value={dep.lunchMinutes} onChange={(e) => setDep({ ...dep, lunchMinutes: e.target.value })} placeholder="Vacío = usar la del horario" /></label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="rounded text-brand" checked={dep.active} onChange={(e) => setDep({ ...dep, active: e.target.checked })} /> Activo</label>
          </div>
        )}
      </Modal>
      <Modal open={!!pos} onClose={() => setPos(null)} title={pos?.id ? "Editar cargo" : "Nuevo cargo"} size="sm" footer={<><Button variant="secondary" onClick={() => setPos(null)}>Cancelar</Button><Button loading={loading} onClick={savePos}>Guardar</Button></>}>
        {pos && (
          <div className="grid gap-3">
            <label className="block"><span className="label">Nombre del cargo</span><input className="input" value={pos.name} onChange={(e) => setPos({ ...pos, name: e.target.value })} /></label>
            <label className="block"><span className="label">Departamento</span><select className="input" value={pos.departmentId} onChange={(e) => setPos({ ...pos, departmentId: e.target.value })}><option value="">General (todos)</option>{deps.map(({ d }) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="rounded text-brand" checked={pos.active} onChange={(e) => setPos({ ...pos, active: e.target.checked })} /> Activo</label>
          </div>
        )}
      </Modal>
    </>
  );
}
