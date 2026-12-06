import { Users, UserCheck, Home, Coffee, Briefcase, UserX, Timer, CheckCircle2, TrendingUp, BarChart3, PieChart, AlertTriangle, Clock4, Download } from "lucide-react";
import { pageUser } from "@/lib/page-auth";
import { getScope } from "@/lib/scope";
import { liveBoard, summarize } from "@/lib/live";
import { dashboardCharts } from "@/lib/dashboard";
import { filterOptions, parseFilters } from "@/lib/admin-common";
import { toLiveView } from "@/lib/live-view";
import { Card, CardHeader, PageHeader, StatCard, EmptyState, LinkButton } from "@/components/ui";
import { Filters } from "@/components/filters";
import { TrendChart, PunctualityChart, ModesChart, HBarChart } from "@/components/charts";
import { LiveTable } from "@/components/live-table";
import { AutoRefresh } from "@/components/client";
import { fmtDate } from "@/lib/time";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dashboard" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const u = await pageUser("dashboard.view");
  const scope = await getScope(u);
  const f = parseFilters(await searchParams);
  const now = new Date();
  const [rows, charts, opts] = await Promise.all([
    liveBoard(scope, f.today, now, { departmentId: f.departmentId, employeeId: f.employeeId, mode: f.mode }),
    dashboardCharts(scope, f),
    filterOptions(scope),
  ]);
  const s = summarize(rows);
  const view = toLiveView(rows.filter((r) => r.status !== "LIBRE" || r.day));
  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow={scope.all ? "Toda la organización" : "Mi equipo"}
        title="Dashboard"
        subtitle={<span className="first-letter:uppercase">{fmtDate(now)}</span>}
        actions={<><AutoRefresh seconds={30} /><LinkButton href={`/api/reports/export?report=general&format=xlsx&from=${f.from}&to=${f.to}${f.departmentId ? `&departmentId=${f.departmentId}` : ""}`} icon={Download}>Exportar</LinkButton></>}
      />
      <Filters defaults={{ desde: f.from, hasta: f.to, fecha: f.date }} departments={opts.departments} employees={opts.employees} />
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4 2xl:grid-cols-8">
        <StatCard label="Colaboradores" value={s.total} icon={Users} tone="slate" />
        <StatCard label="Presentes" value={s.presentes} icon={UserCheck} tone="green" hint="Presencial, activos" />
        <StatCard label="Remotos" value={s.remotos} icon={Home} tone="brand" />
        <StatCard label="En almuerzo" value={s.almuerzo} icon={Coffee} tone="amber" href="/admin/asistencia?vista=almuerzos" />
        <StatCard label="Trabajo externo" value={s.externos} icon={Briefcase} tone="violet" />
        <StatCard label="Ausentes" value={s.ausentes} icon={UserX} tone="red" hint={s.pendientes ? `${s.pendientes} sin marcar aún` : undefined} />
        <StatCard label="Tardanzas hoy" value={s.tardanzas} icon={Timer} tone="amber" />
        <StatCard label="Finalizadas" value={s.finalizadas} icon={CheckCircle2} tone="slate" hint={s.incompletas ? `${s.incompletas} incompletas` : undefined} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Tendencia de asistencia" subtitle={`Jornadas registradas por día · ${f.from} a ${f.to}`} icon={TrendingUp} />
          <div className="px-3 pb-4">{charts.trend.length ? <TrendChart data={charts.trend} /> : <EmptyState icon={TrendingUp} title="Sin datos en el rango" />}</div>
        </Card>
        <Card>
          <CardHeader title="Distribución de modalidades" subtitle="Jornadas en el rango" icon={PieChart} />
          <div className="px-6 pb-6">{charts.modes.some((m) => m.n) ? <ModesChart data={charts.modes} /> : <EmptyState icon={PieChart} title="Sin datos" />}</div>
        </Card>
        <Card>
          <CardHeader title="Puntualidad semanal" subtitle="% de jornadas sin tardanza · 8 semanas" icon={Clock4} />
          <div className="px-3 pb-4"><PunctualityChart data={charts.weekly} /></div>
        </Card>
        <Card>
          <CardHeader title="Horas trabajadas por departamento" subtitle="Tiempo efectivo en el rango" icon={BarChart3} />
          <div className="px-3 pb-4">{charts.byDept.length ? <HBarChart data={charts.byDept} dataKey="hours" nameKey="dept" unit=" h" /> : <EmptyState icon={BarChart3} title="Sin datos" />}</div>
        </Card>
        <Card>
          <CardHeader title="Incidencias" subtitle="Por tipo en el rango" icon={AlertTriangle} action={<a href="/admin/incidencias" className="text-xs font-medium text-brand">Ver todas</a>} />
          <div className="px-3 pb-4">{charts.incidents.length ? <HBarChart data={charts.incidents} dataKey="n" nameKey="type" /> : <EmptyState icon={AlertTriangle} title="Sin incidencias" />}</div>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader title="Colaboradores hoy" subtitle="Toca una fila para ver el detalle de la jornada" icon={Users} action={<a href="/admin/asistencia" className="text-xs font-medium text-brand">Asistencia en vivo →</a>} />
        {view.length ? <LiveTable rows={view} /> : <EmptyState icon={Users} title="Sin colaboradores con jornada programada hoy" />}
      </Card>
    </div>
  );
}
