"use client";
import clsx from "clsx";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { DayDetailModal } from "./day-detail-modal";

export type CalDay = { date: string; weekday: number; kind: "worked" | "late" | "incomplete" | "leave" | "vacation" | "absent" | "off" | "none" | "nodata"; dayId: string | null; label: string | null; incidents: number; isToday: boolean };

const STYLE: Record<CalDay["kind"], string> = {
  worked: "bg-emerald-50 ring-emerald-100 text-emerald-900",
  late: "bg-amber-50 ring-amber-100 text-amber-900",
  incomplete: "bg-rose-50 ring-rose-100 text-rose-900",
  leave: "bg-violet-50 ring-violet-100 text-violet-900",
  vacation: "bg-sky-50 ring-sky-100 text-sky-900",
  absent: "bg-rose-50/60 ring-rose-100 text-rose-800",
  off: "bg-slate-50 ring-transparent text-ink-faint",
  none: "bg-white ring-slate-100 text-ink",
  nodata: "bg-slate-100 ring-slate-200 text-ink-soft",
};
const LABEL: Partial<Record<CalDay["kind"], string>> = { absent: "Ausencia", off: "Libre", nodata: "Sin registro", incomplete: "Incompleta" };

export function CalendarGrid({ days }: { days: CalDay[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const router = useRouter();
  const lead = (days[0].weekday + 6) % 7; // semana inicia lunes
  return (
    <>
      <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold uppercase tracking-wider text-ink-soft sm:gap-2">
        {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((d) => <div key={d} className="pb-1">{d}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
        {Array.from({ length: lead }).map((_, i) => <div key={"e" + i} />)}
        {days.map((d) => (
          <button
            key={d.date}
            disabled={!d.dayId}
            onClick={() => d.dayId && setOpen(d.dayId)}
            className={clsx("relative flex aspect-square flex-col items-start justify-between rounded-xl p-1.5 text-left ring-1 transition sm:aspect-[1.15] sm:p-2.5", STYLE[d.kind], d.dayId && "hover:shadow-lift", d.isToday && "ring-2 ring-brand")}
          >
            <span className="text-xs font-semibold sm:text-sm">{Number(d.date.slice(8))}</span>
            <span className="hidden w-full truncate text-[11px] font-medium sm:block">{d.label ?? LABEL[d.kind] ?? ""}</span>
            {d.incidents > 0 && <AlertTriangle className="absolute right-1.5 top-1.5 h-3 w-3 text-amber-600" />}
          </button>
        ))}
      </div>
      <DayDetailModal dayId={open} onClose={() => setOpen(null)} onChanged={() => router.refresh()} />
    </>
  );
}
