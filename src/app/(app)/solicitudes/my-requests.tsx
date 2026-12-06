"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Inbox, Paperclip, X } from "lucide-react";
import { apiFetch, Button, Modal, useAction } from "@/components/client";
import { Card, EmptyState } from "@/components/ui";
import { StatusBadge, Steps } from "@/components/request-badges";

type Req = { r: { id: string; startDate: string; endDate: string; startTime: string | null; endTime: string | null; reason: string; status: string; attachmentFileId: string | null; createdAt: string }; type: string; file: string | null; steps: { id: string; level: string; decision: string; by: string | null; comment: string | null }[] };
type LT = { id: string; name: string; requiresTime: boolean; requiresAttachment: boolean; approvalLevels: string[]; description: string | null };

export function MyRequests({ requests, types }: { requests: Req[]; types: LT[] }) {
  const router = useRouter();
  const { run, loading } = useAction();
  const [open, setOpen] = useState(false);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Tegucigalpa" });
  const blank = { leaveTypeId: types[0]?.id ?? "", startDate: today, endDate: today, startTime: "08:00", endTime: "12:00", reason: "", description: "", attachmentFileId: null as string | null, fileName: "" };
  const [f, setF] = useState(blank);
  const lt = types.find((t) => t.id === f.leaveTypeId);
  const [uploading, setUploading] = useState(false);

  async function upload(file: File) {
    setUploading(true);
    const fd = new FormData();
    fd.append("file", file);
    const r = await run(() => apiFetch<{ fileId: string }>("/api/uploads", { form: fd }));
    if (r) setF((x) => ({ ...x, attachmentFileId: r.fileId, fileName: file.name }));
    setUploading(false);
  }
  async function submit() {
    const r = await run(
      () => apiFetch("/api/requests", { body: { leaveTypeId: f.leaveTypeId, startDate: f.startDate, endDate: f.endDate, startTime: lt?.requiresTime ? f.startTime : null, endTime: lt?.requiresTime ? f.endTime : null, reason: f.reason, description: f.description || null, attachmentFileId: f.attachmentFileId } }),
      "Solicitud enviada",
    );
    if (r) {
      setOpen(false);
      setF(blank);
      router.refresh();
    }
  }
  return (
    <>
      <Card>
        <div className="flex items-center justify-between px-5 pb-3 pt-5 sm:px-6">
          <h3 className="text-[15px] font-semibold">Solicitudes</h3>
          <Button icon={Plus} onClick={() => setOpen(true)}>Nueva solicitud</Button>
        </div>
        {requests.length ? (
          <ul className="divide-y divide-slate-100">
            {requests.map((x) => (
              <li key={x.r.id} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:px-6">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{x.type}</span>
                    <StatusBadge status={x.r.status} />
                  </div>
                  <div className="mt-0.5 text-sm text-ink-soft">
                    {x.r.startDate}{x.r.endDate !== x.r.startDate && ` → ${x.r.endDate}`}{x.r.startTime && ` · ${x.r.startTime}–${x.r.endTime}`} · {x.r.reason}
                  </div>
                  <div className="mt-1.5"><Steps steps={x.steps} /></div>
                  {x.steps.filter((s) => s.decision === "REJECTED" && s.comment).map((s) => <div key={s.id} className="mt-1 text-xs text-rose-600">Motivo: {s.comment}</div>)}
                </div>
                <div className="flex items-center gap-2">
                  {x.r.attachmentFileId && <a href={`/api/files/${x.r.attachmentFileId}`} className="inline-flex items-center gap-1 text-xs text-brand"><Paperclip className="h-3.5 w-3.5" />{x.file}</a>}
                  {x.r.status === "PENDING" && (
                    <Button size="sm" variant="ghost" icon={X} onClick={async () => { if (await run(() => apiFetch(`/api/requests/${x.r.id}/cancel`, { method: "POST" }), "Solicitud cancelada")) router.refresh(); }}>Cancelar</Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={Inbox} title="No tienes solicitudes" text="Crea una solicitud de permiso, vacaciones u otro tipo." />
        )}
      </Card>
      <Modal open={open} onClose={() => setOpen(false)} title="Nueva solicitud" footer={<><Button variant="secondary" onClick={() => setOpen(false)}>Cancelar</Button><Button loading={loading} disabled={f.reason.trim().length < 3 || uploading} onClick={submit}>Enviar solicitud</Button></>}>
        <div className="grid gap-4">
          <label className="block"><span className="label">Tipo de solicitud</span>
            <select className="input" value={f.leaveTypeId} onChange={(e) => setF({ ...f, leaveTypeId: e.target.value })}>{types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
            {lt && <span className="mt-1 block text-xs text-ink-faint">Aprobación: {lt.approvalLevels.map((l) => ({ SUPERVISOR: "Supervisor", HR: "RR. HH.", MANAGEMENT: "Gerencia" } as Record<string, string>)[l]).join(" → ")}</span>}
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block"><span className="label">Desde</span><input type="date" className="input" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value, endDate: e.target.value > f.endDate ? e.target.value : f.endDate })} /></label>
            <label className="block"><span className="label">Hasta</span><input type="date" className="input" min={f.startDate} value={f.endDate} onChange={(e) => setF({ ...f, endDate: e.target.value })} /></label>
          </div>
          {lt?.requiresTime && (
            <div className="grid grid-cols-2 gap-3">
              <label className="block"><span className="label">Hora inicio</span><input type="time" className="input" value={f.startTime} onChange={(e) => setF({ ...f, startTime: e.target.value })} /></label>
              <label className="block"><span className="label">Hora fin</span><input type="time" className="input" value={f.endTime} onChange={(e) => setF({ ...f, endTime: e.target.value })} /></label>
            </div>
          )}
          <label className="block"><span className="label">Motivo *</span><input className="input" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} maxLength={200} /></label>
          <label className="block"><span className="label">Descripción</span><textarea className="input min-h-[80px]" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} maxLength={1000} /></label>
          <div>
            <span className="label">Documento adjunto {lt?.requiresAttachment ? "*" : "(opcional)"}</span>
            {f.attachmentFileId ? (
              <div className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm"><Paperclip className="h-4 w-4" />{f.fileName}<button className="ml-auto text-ink-faint" onClick={() => setF({ ...f, attachmentFileId: null, fileName: "" })}><X className="h-4 w-4" /></button></div>
            ) : (
              <input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-brand" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
            )}
            <span className="mt-1 block text-xs text-ink-faint">PDF o imagen, máximo 5 MB.</span>
          </div>
        </div>
      </Modal>
    </>
  );
}
