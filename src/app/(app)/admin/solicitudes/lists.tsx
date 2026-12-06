"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, X, Paperclip, Inbox, PencilLine, DoorOpen } from "lucide-react";
import { apiFetch, Button, Modal, useAction } from "@/components/client";
import { Avatar, Badge, Card, EmptyState } from "@/components/ui";
import { StatusBadge, Steps } from "@/components/request-badges";

const TZ = "America/Tegucigalpa";
const dt = (d: string) => new Date(d).toLocaleString("es-HN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: TZ });
const EV: Record<string, string> = { CLOCK_IN: "Entrada", LUNCH_START: "Inicio de almuerzo", LUNCH_END: "Regreso de almuerzo", BREAK_START: "Salida temporal", BREAK_END: "Regreso de salida", CLOCK_OUT: "Salida" };

function DecisionModal({ open, title, reject, onClose, onSubmit, loading }: { open: boolean; title: string; reject: boolean; onClose: () => void; onSubmit: (c: string) => void; loading: boolean }) {
  const [c, setC] = useState("");
  return (
    <Modal open={open} onClose={onClose} title={title} size="sm" footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button variant={reject ? "danger" : "success"} loading={loading} disabled={reject && c.trim().length < 3} onClick={() => onSubmit(c)}>{reject ? "Rechazar" : "Aprobar"}</Button></>}>
      <label className="block"><span className="label">{reject ? "Motivo del rechazo (obligatorio)" : "Comentario (opcional)"}</span><textarea className="input min-h-[80px]" value={c} onChange={(e) => setC(e.target.value)} maxLength={500} /></label>
    </Modal>
  );
}

type Req = { r: { id: string; startDate: string; endDate: string; startTime: string | null; endTime: string | null; reason: string; description: string | null; status: string; attachmentFileId: string | null; createdAt: string }; type: string; name: string; photo: string | null; dept: string | null; file: string | null; steps: { id: string; level: string; decision: string; by: string | null; comment: string | null }[]; canDecide: boolean };

export function ApprovalsList({ rows, pendingView }: { rows: Req[]; pendingView: boolean }) {
  const router = useRouter();
  const { run, loading } = useAction();
  const [d, setD] = useState<null | { id: string; decision: "APPROVED" | "REJECTED" }>(null);
  if (!rows.length) return <Card><EmptyState icon={Inbox} title={pendingView ? "No tienes solicitudes por aprobar" : "Sin solicitudes"} text={pendingView ? "Las nuevas solicitudes de tu equipo aparecerán aquí." : undefined} /></Card>;
  return (
    <Card>
      <ul className="divide-y divide-slate-100">
        {rows.map((x) => (
          <li key={x.r.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:px-6">
            <Avatar name={x.name} fileId={x.photo} size={40} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">{x.name}</span><span className="text-sm text-ink-soft">{x.dept}</span><StatusBadge status={x.r.status} /></div>
              <div className="mt-0.5 text-sm"><b className="font-medium">{x.type}</b> · {x.r.startDate}{x.r.endDate !== x.r.startDate && ` → ${x.r.endDate}`}{x.r.startTime && ` · ${x.r.startTime}–${x.r.endTime}`}</div>
              <div className="text-sm text-ink-soft">{x.r.reason}{x.r.description && ` — ${x.r.description}`}</div>
              <div className="mt-1.5 flex flex-wrap items-center gap-3"><Steps steps={x.steps} />{x.r.attachmentFileId && <a href={`/api/files/${x.r.attachmentFileId}`} className="inline-flex items-center gap-1 text-xs font-medium text-brand"><Paperclip className="h-3.5 w-3.5" />{x.file}</a>}<span className="text-xs text-ink-faint">Enviada {dt(x.r.createdAt)}</span></div>
            </div>
            {x.canDecide && (
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" icon={X} onClick={() => setD({ id: x.r.id, decision: "REJECTED" })}>Rechazar</Button>
                <Button size="sm" variant="success" icon={Check} onClick={() => setD({ id: x.r.id, decision: "APPROVED" })}>Aprobar</Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {d && <DecisionModal open title={d.decision === "APPROVED" ? "Aprobar solicitud" : "Rechazar solicitud"} reject={d.decision === "REJECTED"} loading={loading} onClose={() => setD(null)} onSubmit={async (comment) => { if (await run(() => apiFetch(`/api/requests/${d.id}/decide`, { body: { decision: d.decision, comment: comment || null } }), d.decision === "APPROVED" ? "Solicitud aprobada" : "Solicitud rechazada")) { setD(null); router.refresh(); } }} />}
    </Card>
  );
}

type Corr = { c: { id: string; employeeId: string; eventType: string; requestedAt: string; reason: string; status: string; reviewNote: string | null; createdAt: string }; name: string; workDate: string };
export function CorrectionsList({ rows, selfId }: { rows: Corr[]; selfId: string | null }) {
  const router = useRouter();
  const { run, loading } = useAction();
  const [d, setD] = useState<null | { id: string; decision: "APPROVED" | "REJECTED" }>(null);
  if (!rows.length) return <Card><EmptyState icon={PencilLine} title="Sin solicitudes de corrección" /></Card>;
  return (
    <Card>
      <ul className="divide-y divide-slate-100">
        {rows.map(({ c, name, workDate }) => (
          <li key={c.id} className="flex flex-col gap-2 px-6 py-4 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">{name}</span><Badge tone={c.status === "PENDING" ? "amber" : c.status === "APPROVED" ? "green" : "red"} dot>{({ PENDING: "Pendiente", APPROVED: "Aplicada", REJECTED: "Rechazada", CANCELLED: "Cancelada" } as Record<string, string>)[c.status]}</Badge></div>
              <div className="text-sm">Jornada {workDate} · <b className="font-medium">{EV[c.eventType]}</b> → {dt(c.requestedAt)}</div>
              <div className="text-sm text-ink-soft">{c.reason}{c.reviewNote && ` · Revisión: ${c.reviewNote}`}</div>
            </div>
            {c.status === "PENDING" && c.employeeId !== selfId && (
              <div className="flex gap-2"><Button size="sm" variant="secondary" icon={X} onClick={() => setD({ id: c.id, decision: "REJECTED" })}>Rechazar</Button><Button size="sm" variant="success" icon={Check} onClick={() => setD({ id: c.id, decision: "APPROVED" })}>Aprobar y aplicar</Button></div>
            )}
          </li>
        ))}
      </ul>
      {d && <DecisionModal open title={d.decision === "APPROVED" ? "Aplicar corrección" : "Rechazar corrección"} reject={d.decision === "REJECTED"} loading={loading} onClose={() => setD(null)} onSubmit={async (note) => { if (await run(() => apiFetch(`/api/corrections/${d.id}/review`, { body: { decision: d.decision, note: note || null } }), d.decision === "APPROVED" ? "Corrección aplicada (el registro original se conserva)" : "Corrección rechazada")) { setD(null); router.refresh(); } }} />}
    </Card>
  );
}

type Brk = { b: { id: string; startAt: string; endAt: string | null; breakType: string; reason: string; usedMinutes: number | null; authorizationStatus: string; reviewNote: string | null; countsAsWork: boolean }; name: string; employeeId: string; workDate: string };
export function BreaksList({ rows, selfId }: { rows: Brk[]; selfId: string | null }) {
  const router = useRouter();
  const { run, loading } = useAction();
  const [d, setD] = useState<null | { id: string; decision: "APPROVED" | "REJECTED" }>(null);
  if (!rows.length) return <Card><EmptyState icon={DoorOpen} title="Sin salidas temporales por revisar" /></Card>;
  return (
    <Card>
      <div className="overflow-x-auto">
        <table className="table-base">
          <thead><tr><th>Colaborador</th><th>Fecha</th><th>Salida</th><th>Regreso</th><th>Duración</th><th>Motivo</th><th>Estado</th><th /></tr></thead>
          <tbody>
            {rows.map(({ b, name, employeeId, workDate }) => (
              <tr key={b.id}>
                <td className="font-medium">{name}</td><td>{workDate}</td><td>{dt(b.startAt)}</td><td>{b.endAt ? dt(b.endAt) : "En curso"}</td><td>{b.usedMinutes != null ? `${b.usedMinutes} min` : "—"}</td>
                <td className="max-w-[220px] truncate text-ink-soft">{b.reason}</td>
                <td><Badge tone={b.authorizationStatus === "PENDING" ? "amber" : b.authorizationStatus === "APPROVED" ? "green" : "red"} dot>{({ PENDING: "Pendiente", APPROVED: "Aprobada", REJECTED: "No autorizada" } as Record<string, string>)[b.authorizationStatus]}</Badge></td>
                <td className="whitespace-nowrap text-right">{b.authorizationStatus === "PENDING" && employeeId !== selfId && <><Button size="sm" variant="ghost" onClick={() => setD({ id: b.id, decision: "REJECTED" })}>Rechazar</Button><Button size="sm" variant="secondary" onClick={() => setD({ id: b.id, decision: "APPROVED" })}>Aprobar</Button></>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {d && <DecisionModal open title={d.decision === "APPROVED" ? "Aprobar salida temporal" : "Rechazar salida temporal"} reject={d.decision === "REJECTED"} loading={loading} onClose={() => setD(null)} onSubmit={async (note) => { if (await run(() => apiFetch(`/api/breaks/${d.id}/review`, { body: { decision: d.decision, note: note || null } }), "Revisión registrada")) { setD(null); router.refresh(); } }} />}
    </Card>
  );
}
