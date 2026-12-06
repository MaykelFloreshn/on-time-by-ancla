"use client";
import clsx from "clsx";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Avatar } from "./ui";
import { DayDetailModal } from "./day-detail-modal";
import { MODE_COLORS } from "./charts";

export type LiveRowView = {
  employeeId: string; fullName: string; photoFileId: string | null; departmentName: string | null; positionName: string | null;
  mode: "PRESENCIAL" | "REMOTO" | "EXTERNO"; status: string; statusLabel: string; clockInAt: string | null; lastEventLabel: string | null; lastEventAt: string | null;
  workedMinutes: number; dayId: string | null; extra: string | null; late: number;
};
const TONE: Record<string, string> = {
  PRESENTE: "bg-emerald-50 text-emerald-700 ring-emerald-100", ALMUERZO: "bg-amber-50 text-amber-800 ring-amber-100", SALIDA_TEMPORAL: "bg-sky-50 text-sky-700 ring-sky-100",
  FINALIZADA: "bg-slate-100 text-slate-700 ring-slate-200", INCOMPLETA: "bg-rose-50 text-rose-700 ring-rose-100", AUSENTE: "bg-rose-50 text-rose-700 ring-rose-100",
  PENDIENTE: "bg-white text-ink-soft ring-slate-200", PERMISO: "bg-violet-50 text-violet-700 ring-violet-100", LIBRE: "bg-slate-50 text-ink-faint ring-slate-100",
};
const MODE_L = { PRESENCIAL: "Presencial", REMOTO: "Remoto", EXTERNO: "Externo" };
const t = (d: string | null) => (d ? new Date(d).toLocaleTimeString("es-HN", { hour: "numeric", minute: "2-digit", timeZone: "America/Tegucigalpa" }) : "—");
const m = (v: number) => (v >= 60 ? `${Math.floor(v / 60)} h ${String(v % 60).padStart(2, "0")}` : `${v} min`);

export function LiveTable({ rows }: { rows: LiveRowView[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const router = useRouter();
  return (
    <>
      <div className="overflow-x-auto">
        <table className="table-base">
          <thead><tr><th>Colaborador</th><th>Departamento</th><th>Cargo</th><th>Modalidad</th><th>Entrada</th><th>Último movimiento</th><th>Estado</th><th className="text-right">Trabajado</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.employeeId} className={clsx(r.dayId && "cursor-pointer")} onClick={() => r.dayId && setOpen(r.dayId)}>
                <td><div className="flex items-center gap-3"><Avatar name={r.fullName} fileId={r.photoFileId} size={34} /><div className="min-w-0"><div className="truncate font-medium">{r.fullName}</div>{r.extra && <div className="truncate text-xs text-ink-soft">{r.extra}</div>}</div></div></td>
                <td className="whitespace-nowrap text-ink-soft">{r.departmentName ?? "—"}</td>
                <td className="whitespace-nowrap text-ink-soft">{r.positionName ?? "—"}</td>
                <td className="whitespace-nowrap"><span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: MODE_COLORS[r.mode] }} />{MODE_L[r.mode]}</span></td>
                <td className="whitespace-nowrap tabular-nums">{t(r.clockInAt)}{r.late > 0 && <span className="ml-1.5 text-xs font-medium text-rose-600">+{r.late}′</span>}</td>
                <td className="whitespace-nowrap text-ink-soft">{r.lastEventLabel ? `${r.lastEventLabel} · ${t(r.lastEventAt)}` : "—"}</td>
                <td><span className={clsx("inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset", TONE[r.status])}>{r.statusLabel}</span></td>
                <td className="text-right font-medium tabular-nums">{r.dayId ? m(r.workedMinutes) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <DayDetailModal dayId={open} onClose={() => setOpen(null)} onChanged={() => router.refresh()} />
    </>
  );
}
