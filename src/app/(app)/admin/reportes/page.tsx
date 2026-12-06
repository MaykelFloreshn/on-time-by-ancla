import clsx from "clsx";
import { FileSpreadsheet, FileText, FileDown, Table2 } from "lucide-react";
import { pageUser } from "@/lib/page-auth";
import { getScope } from "@/lib/scope";
import { filterOptions, parseFilters } from "@/lib/admin-common";
import { buildReport, REPORTS, type ReportKey } from "@/lib/reports";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { Filters } from "@/components/filters";
import { addDaysStr, startOfMonthStr, startOfWeekStr } from "@/lib/time";

export const dynamic = "force-dynamic";
export const metadata = { title: "Reportes" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const u = await pageUser("reports.view");
  const sp = await searchParams;
  const scope = await getScope(u);
  const f = parseFilters(sp, 30);
  const key = (sp.reporte in REPORTS ? sp.reporte : "general") as ReportKey;
  const [table, opts] = await Promise.all([buildReport(key, scope, f), filterOptions(scope)]);
  const qs = new URLSearchParams({ report: key, from: f.from, to: f.to, ...(f.departmentId && { departmentId: f.departmentId }), ...(f.employeeId && { employeeId: f.employeeId }), ...(f.mode && { mode: f.mode }) });
  const base = new URLSearchParams(Object.entries(sp).filter(([k]) => k !== "desde" && k !== "hasta"));
  const quick = (from: string, to: string) => { const p = new URLSearchParams(base); p.set("desde", from); p.set("hasta", to); return `?${p}`; };
  const rows = table.rows.slice(0, 300);
  return (
    <div className="animate-fade-up">
      <PageHeader title="Reportes" subtitle="Datos reales de la base de datos. Exporta a Excel, PDF o CSV." />
      <div className="mb-4 flex flex-wrap gap-1.5">
        {(Object.keys(REPORTS) as ReportKey[]).map((k) => {
          const p = new URLSearchParams(sp); p.set("reporte", k);
          return <a key={k} href={`?${p}`} className={clsx("rounded-full px-3.5 py-1.5 text-[13px] font-medium ring-1 transition", k === key ? "bg-navy text-white ring-navy" : "bg-white text-ink-soft ring-slate-200 hover:text-ink")}>{REPORTS[k]}</a>;
        })}
      </div>
      <Filters defaults={{ desde: f.from, hasta: f.to, fecha: f.date }} departments={opts.departments} employees={opts.employees}
        extra={<span className="flex gap-1 text-[13px]">
          <a className="rounded-lg px-2.5 py-1.5 text-ink-soft hover:bg-slate-100" href={quick(f.today, f.today)}>Hoy</a>
          <a className="rounded-lg px-2.5 py-1.5 text-ink-soft hover:bg-slate-100" href={quick(startOfWeekStr(f.today), f.today)}>Semana</a>
          <a className="rounded-lg px-2.5 py-1.5 text-ink-soft hover:bg-slate-100" href={quick(startOfMonthStr(f.today), f.today)}>Mes</a>
          <a className="rounded-lg px-2.5 py-1.5 text-ink-soft hover:bg-slate-100" href={quick(startOfMonthStr(addDaysStr(startOfMonthStr(f.today), -1)), addDaysStr(startOfMonthStr(f.today), -1))}>Mes anterior</a>
        </span>} />
      <Card>
        <CardHeader title={table.title} subtitle={`${table.subtitle} · ${table.rows.length} filas${table.rows.length > 300 ? " (vista previa de 300; la exportación incluye todas)" : ""}`} icon={Table2}
          action={<div className="flex gap-2">
            <a className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-[13px] font-medium text-white hover:bg-emerald-700" href={`/api/reports/export?${qs}&format=xlsx`}><FileSpreadsheet className="h-4 w-4" />Excel</a>
            <a className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-rose-600 px-3 text-[13px] font-medium text-white hover:bg-rose-700" href={`/api/reports/export?${qs}&format=pdf`}><FileText className="h-4 w-4" />PDF</a>
            <a className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white px-3 text-[13px] font-medium ring-1 ring-slate-200 hover:bg-slate-50" href={`/api/reports/export?${qs}&format=csv`}><FileDown className="h-4 w-4" />CSV</a>
          </div>} />
        {rows.length ? (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead><tr>{table.columns.map((c) => <th key={c.key} className={c.numeric ? "text-right" : ""}>{c.label}</th>)}</tr></thead>
              <tbody>
                {rows.map((r, i) => <tr key={i}>{table.columns.map((c) => <td key={c.key} className={clsx(c.numeric && "text-right tabular-nums", c.key === "name" && "whitespace-nowrap font-medium")}>{r[c.key]}</td>)}</tr>)}
                {table.totals && <tr className="bg-slate-50 font-semibold">{table.columns.map((c) => <td key={c.key} className={c.numeric ? "text-right" : ""}>{table.totals![c.key] ?? ""}</td>)}</tr>}
              </tbody>
            </table>
          </div>
        ) : <EmptyState icon={Table2} title="Sin datos para el período y filtros seleccionados" />}
      </Card>
    </div>
  );
}
