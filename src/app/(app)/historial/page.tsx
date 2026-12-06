import { History, Download } from "lucide-react";
import { pageUser } from "@/lib/page-auth";
import { daysInRange, summarizeDays } from "@/lib/me";
import { Card, EmptyState, PageHeader, StatCard, LinkButton } from "@/components/ui";
import { DaysTable } from "@/components/days-table";
import { MonthPicker } from "@/components/month-picker";
import { endOfMonthStr, fmtMinutes, localDateOf } from "@/lib/time";
import { Clock, Timer, Coffee, TrendingUp } from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mi historial" };

export default async function Page({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const u = await pageUser("attendance.view_own");
  if (!u.employee) return null;
  const sp = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(sp.mes ?? "") ? sp.mes! : localDateOf(new Date()).slice(0, 7);
  const from = `${month}-01`;
  const to = endOfMonthStr(from);
  const days = await daysInRange(u.employee.id, from, to);
  const s = summarizeDays(days);
  return (
    <div className="animate-fade-up">
      <PageHeader
        title="Mi historial"
        subtitle="Consulta tus jornadas. Toca una para ver los movimientos o solicitar una corrección."
        actions={
          <>
            <MonthPicker month={month} />
            <LinkButton href={`/api/reports/export?report=individual&format=pdf&from=${from}&to=${to}`} icon={Download}>PDF</LinkButton>
            <LinkButton href={`/api/reports/export?report=individual&format=xlsx&from=${from}&to=${to}`} icon={Download}>Excel</LinkButton>
          </>
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Jornadas" value={s.days} icon={Clock} />
        <StatCard label="Horas trabajadas" value={fmtMinutes(s.worked)} icon={TrendingUp} tone="green" />
        <StatCard label="Tardanzas" value={s.late} icon={Timer} tone="red" hint={s.lateMinutes ? `${s.lateMinutes} min en total` : undefined} />
        <StatCard label="Almuerzo promedio" value={s.days ? fmtMinutes(Math.round(s.lunch / s.days)) : "—"} icon={Coffee} tone="amber" />
      </div>
      <Card>
        {days.length ? (
          <DaysTable rows={JSON.parse(JSON.stringify(days))} />
        ) : (
          <EmptyState icon={History} title="Sin jornadas en este mes" text="Cuando marques tu entrada, tus jornadas aparecerán aquí." />
        )}
      </Card>
    </div>
  );
}
