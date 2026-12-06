"use client";
import clsx from "clsx";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Plus, Pencil, Trash2, Users2, Link2, Coffee, Timer } from "lucide-react";
import { apiFetch, Button, Modal, useAction } from "@/components/client";
import { Badge, Card, CardHeader, EmptyState } from "@/components/ui";

type Day = { weekday: number; isWorkday: boolean; startTime: string | null; endTime: string | null; includesLunch: boolean };
type Sch = { id: string; name: string; description: string | null; toleranceMinutes: number; lunchMinutes: number; isSpecial: boolean; active: boolean; days: Day[] };
type Asg = { id: string; scheduleId: string; employeeId: string | null; departmentId: string | null; workGroupId: string | null; startDate: string; endDate: string | null };
type Opt = { id: string; name: string };
type Group = { id: string; name: string; description: string | null; memberIds: string[] };
const WD = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const ORDER = [1, 2, 3, 4, 5, 6, 0];

export function SchedulesBoard({ data }: { data: { schedules: Sch[]; assignments: Asg[]; departments: Opt[]; employees: Opt[]; groups: Group[] } }) {
  const router = useRouter();
  const { run, loading } = useAction();
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Tegucigalpa" });
  const [edit, setEdit] = useState<null | (Omit<Sch, "id"> & { id?: string })>(null);
  const [asg, setAsg] = useState<null | { scheduleId: string; target: "employee" | "department" | "workGroup"; targetId: string; startDate: string; endDate: string }>(null);
  const [grp, setGrp] = useState<null | { id?: string; name: string; description: string; memberIds: string[] }>(null);
  const blankDays = (): Day[] => [0, 1, 2, 3, 4, 5, 6].map((w) => ({ weekday: w, isWorkday: w >= 1 && w <= 5, startTime: w >= 1 && w <= 5 ? "08:00" : null, endTime: w >= 1 && w <= 5 ? "17:00" : null, includesLunch: true }));
  const nameOf = (a: Asg) => a.employeeId ? `Colaborador: ${data.employees.find((e) => e.id === a.employeeId)?.name ?? "—"}` : a.departmentId ? `Departamento: ${data.departments.find((e) => e.id === a.departmentId)?.name ?? "—"}` : `Grupo: ${data.groups.find((e) => e.id === a.workGroupId)?.name ?? "—"}`;

  async function saveSchedule() {
    const e = edit!;
    const body = { ...(e.id && { id: e.id }), name: e.name, description: e.description || null, toleranceMinutes: Number(e.toleranceMinutes), lunchMinutes: Number(e.lunchMinutes), isSpecial: e.isSpecial, active: e.active, days: e.days.map((d) => ({ ...d, startTime: d.isWorkday ? d.startTime : null, endTime: d.isWorkday ? d.endTime : null })) };
    if (await run(() => apiFetch("/api/admin/schedules", { method: e.id ? "PATCH" : "POST", body }), "Horario guardado")) { setEdit(null); router.refresh(); }
  }
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        <Button icon={Plus} onClick={() => setEdit({ name: "", description: "", toleranceMinutes: 10, lunchMinutes: 60, isSpecial: false, active: true, days: blankDays() })}>Nuevo horario</Button>
        <Button variant="secondary" icon={Users2} onClick={() => setGrp({ name: "", description: "", memberIds: [] })}>Nuevo grupo de trabajo</Button>
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        {data.schedules.map((s) => {
          const as = data.assignments.filter((a) => a.scheduleId === s.id);
          return (
            <Card key={s.id} className={clsx(!s.active && "opacity-60")}>
              <CardHeader title={<span className="flex items-center gap-2">{s.name}{s.isSpecial && <Badge tone="violet">Especial</Badge>}{!s.active && <Badge>Inactivo</Badge>}</span>} subtitle={s.description ?? undefined} icon={CalendarClock}
                action={<button onClick={() => setEdit({ ...s, days: ORDER.map((w) => s.days.find((d) => d.weekday === w) ?? { weekday: w, isWorkday: false, startTime: null, endTime: null, includesLunch: true }) })} className="rounded-lg p-1.5 text-ink-faint hover:bg-slate-100 hover:text-ink" aria-label="Editar"><Pencil className="h-4 w-4" /></button>} />
              <div className="px-6 pb-6">
                <div className="mb-4 flex flex-wrap gap-2 text-xs"><Badge tone="amber"><Coffee className="h-3 w-3" /> Almuerzo flexible {s.lunchMinutes} min</Badge><Badge tone="slate"><Timer className="h-3 w-3" /> Tolerancia {s.toleranceMinutes} min</Badge></div>
                <div className="-mx-1 overflow-x-auto px-1"><div className="grid min-w-[300px] grid-cols-7 gap-1 text-center sm:gap-1.5">
                  {ORDER.map((w) => {
                    const d = s.days.find((x) => x.weekday === w);
                    return (
                      <div key={w} className={clsx("rounded-xl px-1 py-2", d?.isWorkday ? "bg-brand-50 text-brand-800" : "bg-slate-50 text-ink-faint")}>
                        <div className="text-[10px] font-semibold uppercase">{WD[w].slice(0, 3)}</div>
                        <div className="mt-1 text-[10px] font-medium leading-tight sm:text-[11px]">{d?.isWorkday ? <>{d.startTime}<br />{d.endTime}</> : "Libre"}</div>
                      </div>
                    );
                  })}
                </div></div>
                <div className="mt-5">
                  <div className="mb-2 flex items-center justify-between"><span className="text-[11px] font-semibold uppercase tracking-wider text-ink-soft">Asignaciones</span><button onClick={() => setAsg({ scheduleId: s.id, target: "department", targetId: "", startDate: today, endDate: "" })} className="inline-flex items-center gap-1 text-xs font-medium text-brand"><Link2 className="h-3.5 w-3.5" /> Asignar</button></div>
                  {as.length ? (
                    <ul className="space-y-1.5">
                      {as.map((a) => (
                        <li key={a.id} className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-1.5 text-sm">
                          <span className="flex-1 truncate">{nameOf(a)}</span>
                          <span className="text-xs text-ink-soft">desde {a.startDate}{a.endDate && ` hasta ${a.endDate}`}</span>
                          <button aria-label="Quitar asignación" className="text-ink-faint hover:text-rose-600" onClick={async () => { if (await run(() => apiFetch("/api/admin/schedule-assignments", { method: "DELETE", body: { id: a.id } }), "Asignación eliminada")) router.refresh(); }}><Trash2 className="h-3.5 w-3.5" /></button>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="text-sm text-ink-soft">Sin asignaciones.</p>}
                </div>
              </div>
            </Card>
          );
        })}
      </div>
      <Card>
        <CardHeader title="Grupos de trabajo" subtitle="Permiten asignar un horario a un conjunto de colaboradores de distintos departamentos." icon={Users2} />
        {data.groups.length ? (
          <ul className="divide-y divide-slate-100">
            {data.groups.map((g) => (
              <li key={g.id} className="flex items-center gap-3 px-6 py-3 text-sm">
                <div className="flex-1"><div className="font-medium">{g.name}</div><div className="text-xs text-ink-soft">{g.memberIds.length} integrantes{g.description ? ` · ${g.description}` : ""}</div></div>
                <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setGrp({ id: g.id, name: g.name, description: g.description ?? "", memberIds: g.memberIds })}>Editar</Button>
              </li>
            ))}
          </ul>
        ) : <EmptyState icon={Users2} title="Sin grupos de trabajo" />}
      </Card>

      <Modal open={!!edit} onClose={() => setEdit(null)} size="lg" title={edit?.id ? "Editar horario" : "Nuevo horario"} footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancelar</Button><Button loading={loading} onClick={saveSchedule}>Guardar horario</Button></>}>
        {edit && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block sm:col-span-2"><span className="label">Nombre</span><input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></label>
              <label className="block sm:col-span-2"><span className="label">Descripción</span><input className="input" value={edit.description ?? ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></label>
              <label className="block"><span className="label">Tolerancia de entrada (min)</span><input type="number" min={0} max={240} className="input" value={edit.toleranceMinutes} onChange={(e) => setEdit({ ...edit, toleranceMinutes: Number(e.target.value) })} /></label>
              <label className="block"><span className="label">Almuerzo flexible permitido (min)</span><input type="number" min={0} max={240} className="input" value={edit.lunchMinutes} onChange={(e) => setEdit({ ...edit, lunchMinutes: Number(e.target.value) })} /></label>
            </div>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" className="rounded text-brand" checked={edit.isSpecial} onChange={(e) => setEdit({ ...edit, isSpecial: e.target.checked })} /> Horario especial / jornada extraordinaria</label>
              <label className="flex items-center gap-2"><input type="checkbox" className="rounded text-brand" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Activo</label>
            </div>
            <div className="overflow-hidden rounded-2xl ring-1 ring-slate-100">
              {ORDER.map((w) => {
                const i = edit.days.findIndex((d) => d.weekday === w);
                const d = edit.days[i];
                const upd = (p: Partial<Day>) => setEdit({ ...edit, days: edit.days.map((x, k) => (k === i ? { ...x, ...p } : x)) });
                return (
                  <div key={w} className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-4 py-2.5 last:border-0">
                    <label className="flex w-32 items-center gap-2 text-sm font-medium"><input type="checkbox" className="rounded text-brand" checked={d.isWorkday} onChange={(e) => upd({ isWorkday: e.target.checked, startTime: d.startTime ?? "08:00", endTime: d.endTime ?? "17:00" })} />{WD[w]}</label>
                    {d.isWorkday ? (
                      <>
                        <input type="time" className="input h-9 w-28" value={d.startTime ?? ""} onChange={(e) => upd({ startTime: e.target.value })} />
                        <span className="text-xs text-ink-faint">a</span>
                        <input type="time" className="input h-9 w-28" value={d.endTime ?? ""} onChange={(e) => upd({ endTime: e.target.value })} />
                        <label className="ml-auto flex items-center gap-1.5 text-xs text-ink-soft"><input type="checkbox" className="rounded text-brand" checked={d.includesLunch} onChange={(e) => upd({ includesLunch: e.target.checked })} /> Incluye almuerzo</label>
                      </>
                    ) : <span className="text-sm text-ink-faint">Día libre</span>}
                  </div>
                );
              })}
            </div>
            <p className="text-xs text-ink-soft">El almuerzo es flexible: no tiene hora fija; se controla por duración. Si la hora de salida es menor que la de entrada, se interpreta como turno que termina al día siguiente.</p>
          </div>
        )}
      </Modal>

      <Modal open={!!asg} onClose={() => setAsg(null)} title="Asignar horario" footer={<><Button variant="secondary" onClick={() => setAsg(null)}>Cancelar</Button><Button loading={loading} disabled={!asg?.targetId} onClick={async () => { if (await run(() => apiFetch("/api/admin/schedule-assignments", { body: { ...asg, endDate: asg!.endDate || null } }), "Horario asignado")) { setAsg(null); router.refresh(); } }}>Asignar</Button></>}>
        {asg && (
          <div className="grid gap-3">
            <div className="flex gap-2">{([["department", "Departamento"], ["employee", "Colaborador"], ["workGroup", "Grupo"]] as const).map(([k, l]) => <button key={k} onClick={() => setAsg({ ...asg, target: k, targetId: "" })} className={clsx("flex-1 rounded-xl px-3 py-2 text-sm font-medium ring-1", asg.target === k ? "bg-brand text-white ring-brand" : "ring-slate-200")}>{l}</button>)}</div>
            <select className="input" value={asg.targetId} onChange={(e) => setAsg({ ...asg, targetId: e.target.value })}>
              <option value="">Selecciona…</option>
              {(asg.target === "department" ? data.departments : asg.target === "employee" ? data.employees : data.groups).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
            <div className="grid grid-cols-2 gap-3">
              <label className="block"><span className="label">Vigente desde</span><input type="date" className="input" value={asg.startDate} onChange={(e) => setAsg({ ...asg, startDate: e.target.value })} /></label>
              <label className="block"><span className="label">Hasta (opcional)</span><input type="date" className="input" value={asg.endDate} onChange={(e) => setAsg({ ...asg, endDate: e.target.value })} /></label>
            </div>
            <p className="text-xs text-ink-soft">Prioridad: colaborador &gt; grupo de trabajo &gt; departamento. Dentro de cada nivel prevalece la asignación más reciente.</p>
          </div>
        )}
      </Modal>

      <Modal open={!!grp} onClose={() => setGrp(null)} title={grp?.id ? "Editar grupo" : "Nuevo grupo de trabajo"} footer={<><Button variant="secondary" onClick={() => setGrp(null)}>Cancelar</Button><Button loading={loading} disabled={!grp?.name.trim()} onClick={async () => { if (await run(() => apiFetch("/api/admin/work-groups", { method: grp!.id ? "PATCH" : "POST", body: { ...(grp!.id && { id: grp!.id }), name: grp!.name, description: grp!.description || null, memberIds: grp!.memberIds } }), "Grupo guardado")) { setGrp(null); router.refresh(); } }}>Guardar</Button></>}>
        {grp && (
          <div className="grid gap-3">
            <label className="block"><span className="label">Nombre</span><input className="input" value={grp.name} onChange={(e) => setGrp({ ...grp, name: e.target.value })} /></label>
            <label className="block"><span className="label">Descripción</span><input className="input" value={grp.description} onChange={(e) => setGrp({ ...grp, description: e.target.value })} /></label>
            <div><span className="label">Integrantes ({grp.memberIds.length})</span>
              <div className="max-h-64 space-y-1 overflow-y-auto rounded-xl p-2 ring-1 ring-slate-200">
                {data.employees.map((e) => <label key={e.id} className="flex items-center gap-2 rounded-lg px-2 py-1 text-sm hover:bg-slate-50"><input type="checkbox" className="rounded text-brand" checked={grp.memberIds.includes(e.id)} onChange={(ev) => setGrp({ ...grp, memberIds: ev.target.checked ? [...grp.memberIds, e.id] : grp.memberIds.filter((x) => x !== e.id) })} />{e.name}</label>)}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
