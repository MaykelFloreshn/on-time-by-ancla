import clsx from "clsx";
import { pageUser } from "@/lib/page-auth";
import { daysInRange, incidentsInRange, leavesInRange, summarizeDays } from "@/lib/me";
import { resolveSchedule } from "@/lib/schedule";
import { db } from "@/db";
import { Card, PageHeader } from "@/components/ui";
import { MonthPicker } from "@/components/month-picker";
import { CalendarGrid, type CalDay } from "@/components/calendar-grid";
import { eachDate, endOfMonthStr, fmtMinutes, localDateOf, localWeekday } from "@/lib/time";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mi calendario" };

export default async function Page({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const u = await pageUser("attendance.view_own");
  if (!u.employee) return null;
  const sp = await searchParams;
  const today = localDateOf(new Date());
  const month = /^\d{4}-\d{2}$/.test(sp.mes ?? "") ? sp.mes! : today.slice(0, 7);
  const from = `${month}-01`;
  const to = endOfMonthStr(from);
  const [days, leaves, incs] = await Promise.all([daysInRange(u.employee.id, from, to), leavesInRange(u.employee.id, from, to), incidentsInRange(u.employee.id, from, to)]);
  const cal: CalDay[] = [];
  for (const date of eachDate(from, to)) {
    const d = days.find((x) => x.workDate === date);
    const leave = leaves.find((l) => l.r.status === "APPROVED" && l.r.startDate <= date && l.r.endDate >= date);
    const inc = incs.filter((i) => i.workDate === date);
    let kind: CalDay["kind"] = "none";
    if (d) kind = d.status === "INCOMPLETE" ? "incomplete" : d.lateMinutes > 0 ? "late" : "worked";
    else if (leave) kind = leave.code === "VACACIONES" ? "vacation" : "leave";
    else if (date < today) {
      const sch = await resolveSchedule(db, u.employee.id, date);
      kind = sch.isWorkday ? (inc.some((i) => i.type === "ABSENCE" && i.status !== "JUSTIFIED") ? "absent" : "nodata") : "off";
    } else {
      const sch = await resolveSchedule(db, u.employee.id, date);
      kind = sch.isWorkday ? "none" : "off";
    }
    cal.push({
      date,
      weekday: localWeekday(date),
      kind,
      dayId: d?.id ?? null,
      label: d ? `${fmtMinutes(d.workedMinutes)}` : leave ? leave.name : null,
      incidents: inc.length,
      isToday: date === today,
    });
  }
  const s = summarizeDays(days);
  const legend: [CalDay["kind"], string][] = [["worked", "Trabajado"], ["late", "Tardanza"], ["incomplete", "Incompleta"], ["leave", "Permiso"], ["vacation", "Vacaciones"], ["absent", "Ausencia"], ["off", "Libre"]];
  return (
    <div className="animate-fade-up">
      <PageHeader title="Mi calendario" subtitle="Toca un día con jornada para ver sus movimientos." actions={<MonthPicker month={month} />} />
      <div className="grid gap-6 xl:grid-cols-[1fr_300px]">
        <Card className="p-4 sm:p-6"><CalendarGrid days={cal} /></Card>
        <div className="space-y-6">
          <Card className="p-5">
            <div className="text-sm font-semibold">Resumen del mes</div>
            <dl className="mt-3 space-y-2 text-sm">
              {[["Días trabajados", s.days], ["Horas trabajadas", fmtMinutes(s.worked)], ["Tardanzas", s.late], ["Ausencias", incs.filter((i) => i.type === "ABSENCE" && i.status !== "JUSTIFIED").length], ["Permisos aprobados", leaves.filter((l) => l.r.status === "APPROVED").length], ["Incidencias", incs.length], ["Horas extra", fmtMinutes(s.overtime)]].map(([k, v]) => (
                <div key={k as string} className="flex justify-between"><dt className="text-ink-soft">{k}</dt><dd className="font-semibold tabular-nums">{v}</dd></div>
              ))}
            </dl>
          </Card>
          <Card className="p-5">
            <div className="mb-3 text-sm font-semibold">Leyenda</div>
            <ul className="grid grid-cols-2 gap-2 text-xs">
              {legend.map(([k, l]) => <li key={k} className="flex items-center gap-2"><span className={clsx("h-3 w-3 rounded", KIND_DOT[k])} />{l}</li>)}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}
const KIND_DOT: Record<string, string> = { worked: "bg-emerald-500", late: "bg-amber-500", incomplete: "bg-rose-500", leave: "bg-violet-500", vacation: "bg-sky-500", absent: "bg-rose-300", off: "bg-slate-200", none: "bg-white ring-1 ring-slate-200", nodata: "bg-slate-300" };
