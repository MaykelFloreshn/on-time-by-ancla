"use client";
import { useState } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { apiFetch, Button, Modal, useAction } from "@/components/client";
import { Avatar, Badge, Card, EmptyState, type Tone } from "@/components/ui";
import { DayDetailModal } from "@/components/day-detail-modal";

const STATUS: Record<string, [string, Tone]> = { OPEN: ["Abierta", "amber"], JUSTIFIED: ["Justificada", "sky"], RESOLVED: ["Resuelta", "green"], DISMISSED: ["Descartada", "slate"] };

export function IncidentSelects({ status, type }: { status: string; type: string }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const set = (k: string, v: string) => { const p = new URLSearchParams(sp.toString()); if (v) p.set(k, v); else p.delete(k); router.push(`${path}?${p}`); };
  const cls = "input h-9 w-auto py-1.5 text-[13px]";
  return (
    <>
      <select className={cls} value={status} onChange={(e) => set("estado", e.target.value)} aria-label="Estado"><option value="">Abiertas</option><option value="JUSTIFIED">Justificadas</option><option value="RESOLVED">Resueltas</option><option value="DISMISSED">Descartadas</option><option value="todas">Todas</option></select>
      <select className={cls} value={type} onChange={(e) => set("tipo", e.target.value)} aria-label="Tipo">
        <option value="">Todos los tipos</option>
        {Object.entries({ LATE: "Tardanza", EARLY_LEAVE: "Salida anticipada", LUNCH_EXCEEDED: "Almuerzo excedido", MISSING_LUNCH_RETURN: "Sin regreso de almuerzo", MISSING_BREAK_RETURN: "Sin regreso de salida", UNCLOSED_DAY: "Jornada sin cerrar", ABSENCE: "Ausencia", LOCATION_UNVERIFIED: "Ubicación no verificada", BREAK_UNAUTHORIZED: "Salida no autorizada" }).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
    </>
  );
}

type Row = { i: { id: string; employeeId: string; attendanceDayId: string | null; workDate: string; type: string; minutes: number | null; description: string; status: string; resolution: string | null; resolvedAt: string | null }; name: string; photo: string | null; dept: string | null; resolvedBy: string | null };

export function IncidentsTable({ rows, canManage, canCorrect, selfId, labels }: { rows: Row[]; canManage: boolean; canCorrect: boolean; selfId: string | null; labels: Record<string, string> }) {
  const router = useRouter();
  const { run, loading } = useAction();
  const [sel, setSel] = useState<null | { id: string; status: string; resolution: string }>(null);
  const [day, setDay] = useState<string | null>(null);
  if (!rows.length) return <Card><EmptyState icon={CheckCircle2} title="No hay incidencias con estos filtros" /></Card>;
  return (
    <Card>
      <div className="overflow-x-auto">
        <table className="table-base">
          <thead><tr><th>Fecha</th><th>Colaborador</th><th>Tipo</th><th>Detalle</th><th>Estado</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.i.id}>
                <td className="whitespace-nowrap">{r.i.workDate}</td>
                <td><div className="flex items-center gap-2.5"><Avatar name={r.name} fileId={r.photo} size={30} /><div><div className="whitespace-nowrap font-medium">{r.name}</div><div className="text-xs text-ink-soft">{r.dept}</div></div></div></td>
                <td className="whitespace-nowrap"><span className="inline-flex items-center gap-1.5"><AlertTriangle className="h-3.5 w-3.5 text-amber-500" />{labels[r.i.type]}{r.i.minutes ? <span className="text-ink-soft">· {r.i.minutes} min</span> : null}</span></td>
                <td className="max-w-md text-ink-soft"><div className="line-clamp-2">{r.i.description}</div>{r.i.resolution && <div className="mt-0.5 text-xs text-emerald-700">{r.resolvedBy ? `${r.resolvedBy}: ` : ""}{r.i.resolution}</div>}</td>
                <td><Badge tone={STATUS[r.i.status][1]} dot>{STATUS[r.i.status][0]}</Badge></td>
                <td className="whitespace-nowrap text-right">
                  {r.i.attendanceDayId && <Button size="sm" variant="ghost" onClick={() => setDay(r.i.attendanceDayId)}>{canCorrect && r.i.employeeId !== selfId ? "Ver / corregir" : "Ver jornada"}</Button>}
                  {canManage && r.i.employeeId !== selfId && <Button size="sm" variant="secondary" onClick={() => setSel({ id: r.i.id, status: r.i.status === "OPEN" ? "JUSTIFIED" : "OPEN", resolution: "" })}>{r.i.status === "OPEN" ? "Resolver" : "Reabrir"}</Button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Modal open={!!sel} onClose={() => setSel(null)} title="Actualizar incidencia" size="sm" footer={<><Button variant="secondary" onClick={() => setSel(null)}>Cancelar</Button><Button loading={loading} disabled={(sel?.resolution.trim().length ?? 0) < 3} onClick={async () => { if (await run(() => apiFetch("/api/admin/incidents", { body: sel }), "Incidencia actualizada")) { setSel(null); router.refresh(); } }}>Guardar</Button></>}>
        {sel && (
          <div className="grid gap-3">
            <label className="block"><span className="label">Nuevo estado</span><select className="input" value={sel.status} onChange={(e) => setSel({ ...sel, status: e.target.value })}><option value="JUSTIFIED">Justificada</option><option value="RESOLVED">Resuelta</option><option value="DISMISSED">Descartada</option><option value="OPEN">Abierta</option></select></label>
            <label className="block"><span className="label">Motivo / resolución (obligatorio)</span><textarea className="input min-h-[80px]" value={sel.resolution} onChange={(e) => setSel({ ...sel, resolution: e.target.value })} maxLength={500} /></label>
            <p className="text-xs text-ink-soft">Si la incidencia proviene de una marcación incorrecta, usa “Ver / corregir” para corregir el movimiento; la incidencia se resolverá automáticamente al recalcular.</p>
          </div>
        )}
      </Modal>
      <DayDetailModal dayId={day} onClose={() => setDay(null)} onChanged={() => router.refresh()} />
    </Card>
  );
}
