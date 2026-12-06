"use client";
import clsx from "clsx";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { DayDetailModal } from "./day-detail-modal";

export type DayRow = {
  id: string;
  workDate: string;
  employeeName?: string;
  workMode: string;
  status: string;
  clockInAt: string | null;
  clockOutAt: string | null;
  lunchMinutes: number;
  workedMinutes: number;
  lateMinutes: number;
  overtimeMinutes: number;
};

const TZ = "America/Tegucigalpa";
const t = (d: string | null) => (d ? new Date(d).toLocaleTimeString("es-HN", { hour: "numeric", minute: "2-digit", timeZone: TZ }) : "—");
const m = (v: number) => (v >= 60 ? `${Math.floor(v / 60)} h ${String(v % 60).padStart(2, "0")}` : `${v} min`);
const MODE: Record<string, string> = { PRESENCIAL: "Presencial", REMOTO: "Remoto", EXTERNO: "Externo" };
const STATUS: Record<string, [string, string]> = {
  WORKING: ["En curso", "bg-emerald-50 text-emerald-700"],
  ON_LUNCH: ["En almuerzo", "bg-amber-50 text-amber-800"],
  ON_BREAK: ["Salida temporal", "bg-sky-50 text-sky-700"],
  CLOSED: ["Completa", "bg-slate-100 text-slate-700"],
  INCOMPLETE: ["Incompleta", "bg-rose-50 text-rose-700"],
};

export function DaysTable({ rows, showEmployee }: { rows: DayRow[]; showEmployee?: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const router = useRouter();
  return (
    <>
      <div className="overflow-x-auto">
        <table className="table-base">
          <thead>
            <tr>
              <th>Fecha</th>
              {showEmployee && <th>Colaborador</th>}
              <th>Modalidad</th>
              <th>Entrada</th>
              <th>Salida</th>
              <th>Almuerzo</th>
              <th>Trabajado</th>
              <th>Tardanza</th>
              <th>Estado</th>
              <th className="w-8" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="cursor-pointer" onClick={() => setOpen(r.id)}>
                <td className="whitespace-nowrap font-medium first-letter:uppercase">{new Date(r.workDate + "T12:00:00").toLocaleDateString("es-HN", { weekday: "short", day: "numeric", month: "short" })}</td>
                {showEmployee && <td className="whitespace-nowrap">{r.employeeName}</td>}
                <td className="text-ink-soft">{MODE[r.workMode]}</td>
                <td className="tabular-nums">{t(r.clockInAt)}</td>
                <td className="tabular-nums">{t(r.clockOutAt)}</td>
                <td className="tabular-nums">{m(r.lunchMinutes)}</td>
                <td className="font-medium tabular-nums">{m(r.workedMinutes)}</td>
                <td className={clsx("tabular-nums", r.lateMinutes ? "font-medium text-rose-600" : "text-ink-faint")}>{r.lateMinutes ? `${r.lateMinutes} min` : "—"}</td>
                <td>
                  <span className={clsx("inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium", STATUS[r.status][1])}>{STATUS[r.status][0]}</span>
                </td>
                <td><ChevronRight className="h-4 w-4 text-ink-faint" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <DayDetailModal dayId={open} onClose={() => setOpen(null)} onChanged={() => router.refresh()} />
    </>
  );
}
