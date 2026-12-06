import { Clock, TrendingUp, Timer, Coffee, CalendarRange, AlarmClockPlus } from "lucide-react";
import { pageUser } from "@/lib/page-auth";
import { daysInRange, summarizeDays } from "@/lib/me";
import { Card, CardHeader, EmptyState, PageHeader, StatCard } from "@/components/ui";
import { DaysTable } from "@/components/days-table";
import { addDaysStr, endOfMonthStr, fmtMinutes, localDateOf, startOfMonthStr, startOfWeekStr } from "@/lib/time";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mi asistencia" };

export default async function Page() {
  const u = await pageUser("attendance.view_own");
  if (!u.employee) return null;
  const today = localDateOf(new Date());
  const ws = startOfWeekStr(today);
  const ms = startOfMonthStr(today);
  const [week, month] = await Promise.all([daysInRange(u.employee.id, ws, addDaysStr(ws, 6)), daysInRange(u.employee.id, ms, endOfMonthStr(today))]);
  const w = summarizeDays(week);
  const m = summarizeDays(month);
  return (
    <div className="animate-fade-up space-y-8">
      <PageHeader title="Mi asistencia" subtitle="Resumen semanal y mensual de tus jornadas. Se calcula el tiempo efectivo (presencia menos almuerzo y salidas personales)." />
      <section>
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.12em] text-ink-soft">Esta semana</h2>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          <StatCard label="Jornadas" value={w.days} icon={Clock} />
          <StatCard label="Trabajado" value={fmtMinutes(w.worked)} icon={TrendingUp} tone="green" />
          <StatCard label="Tardanzas" value={w.late} icon={Timer} tone="red" />
          <StatCard label="Almuerzo total" value={fmtMinutes(w.lunch)} icon={Coffee} tone="amber" />
          <StatCard label="Horas extra" value={fmtMinutes(w.overtime)} icon={AlarmClockPlus} tone="violet" />
        </div>
      </section>
      <section>
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.12em] text-ink-soft">Este mes</h2>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          <StatCard label="Jornadas" value={m.days} icon={CalendarRange} />
          <StatCard label="Trabajado" value={fmtMinutes(m.worked)} icon={TrendingUp} tone="green" />
          <StatCard label="Tardanzas" value={m.late} icon={Timer} tone="red" hint={m.lateMinutes ? `${m.lateMinutes} min` : undefined} />
          <StatCard label="Incompletas" value={m.incomplete} icon={Clock} tone="slate" />
          <StatCard label="Horas extra" value={fmtMinutes(m.overtime)} icon={AlarmClockPlus} tone="violet" />
        </div>
      </section>
      <Card>
        <CardHeader title="Jornadas de la semana" icon={CalendarRange} />
        {week.length ? <DaysTable rows={JSON.parse(JSON.stringify(week))} /> : <EmptyState icon={Clock} title="Sin jornadas esta semana" />}
      </Card>
    </div>
  );
}
