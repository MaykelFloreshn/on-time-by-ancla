import clsx from "clsx";
import { Coffee, Activity, Users } from "lucide-react";
import { pageUser } from "@/lib/page-auth";
import { getScope } from "@/lib/scope";
import { liveBoard, summarize, LIVE_LABEL, type LiveStatus } from "@/lib/live";
import { filterOptions, parseFilters } from "@/lib/admin-common";
import { toLiveView } from "@/lib/live-view";
import { getSettings } from "@/lib/settings";
import { Card, CardHeader, PageHeader, EmptyState, Avatar } from "@/components/ui";
import { Filters } from "@/components/filters";
import { LiveTable } from "@/components/live-table";
import { AutoRefresh } from "@/components/client";
import { fmtMinutes, fmtTime, fmtDate } from "@/lib/time";
import { LunchAuthorize } from "./lunch-authorize";

export const dynamic = "force-dynamic";
export const metadata = { title: "Asistencia en vivo" };

const ORDER: LiveStatus[] = ["PRESENTE", "ALMUERZO", "SALIDA_TEMPORAL", "INCOMPLETA", "AUSENTE", "PENDIENTE", "PERMISO", "FINALIZADA", "LIBRE"];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const u = await pageUser("attendance.view_live");
  const sp = await searchParams;
  const scope = await getScope(u);
  const f = parseFilters(sp);
  const settings = await getSettings();
  const now = new Date();
  const [rows, opts] = await Promise.all([liveBoard(scope, f.date, now, { departmentId: f.departmentId, mode: f.mode }), filterOptions(scope)]);
  const s = summarize(rows);
  const estado = sp.estado as LiveStatus | undefined;
  const shown = rows.filter((r) => (estado ? r.status === estado : true)).sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
  const lunches = rows.filter((r) => r.lunch);
  const counts = Object.fromEntries(ORDER.map((k) => [k, rows.filter((r) => r.status === k).length]));
  return (
    <div className="animate-fade-up space-y-6">
      <PageHeader title="Asistencia en vivo" subtitle={<span className="first-letter:uppercase">{fmtDate(f.date)}</span>} actions={<AutoRefresh seconds={20} />} />
      <Filters defaults={{ desde: f.from, hasta: f.to, fecha: f.date }} show={["date", "dept", "mode"]} departments={opts.departments} />

      <Card>
        <CardHeader title="Colaboradores almorzando ahora" subtitle={`Almuerzo flexible · alerta ${settings.lunchWarningMinutes} min antes de exceder`} icon={Coffee} />
        {lunches.length ? (
          <ul className="grid gap-3 px-5 pb-5 sm:grid-cols-2 sm:px-6 xl:grid-cols-3">
            {lunches.map((r) => {
              const l = r.lunch!;
              const over = l.elapsedMinutes > l.allowedMinutes;
              const near = !over && l.elapsedMinutes >= l.allowedMinutes - settings.lunchWarningMinutes;
              const pct = Math.min(100, (l.elapsedMinutes / Math.max(1, l.allowedMinutes)) * 100);
              return (
                <li key={r.employeeId} className={clsx("rounded-2xl p-4 ring-1", over ? "bg-rose-50/60 ring-rose-100" : near ? "bg-amber-50/60 ring-amber-100" : "bg-slate-50/60 ring-slate-100")}>
                  <div className="flex items-center gap-3">
                    <Avatar name={r.fullName} fileId={r.photoFileId} size={36} />
                    <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{r.fullName}</div><div className="text-xs text-ink-soft">Desde {fmtTime(l.startAt)} · permitido {fmtMinutes(l.allowedMinutes)}</div></div>
                    <div className={clsx("text-right text-lg font-semibold tabular-nums", over ? "text-rose-600" : near ? "text-amber-700" : "text-ink")}>{fmtMinutes(l.elapsedMinutes)}</div>
                  </div>
                  <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white"><div className={clsx("h-full rounded-full", over ? "bg-rose-500" : near ? "bg-amber-500" : "bg-brand-400")} style={{ width: `${pct}%` }} /></div>
                  <div className={clsx("mt-2 text-xs font-medium", over ? "text-rose-700" : near ? "text-amber-800" : "text-ink-soft")}>
                    {over ? `Excedido por ${fmtMinutes(l.elapsedMinutes - l.allowedMinutes)}` : near ? `Por exceder · quedan ${fmtMinutes(l.allowedMinutes - l.elapsedMinutes)}` : `Dentro del tiempo · quedan ${fmtMinutes(l.allowedMinutes - l.elapsedMinutes)}`}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState icon={Coffee} title="Nadie está almorzando en este momento" />
        )}
      </Card>

      <LunchAuthorize scopeAll={scope.all} date={f.date} employeeIds={scope.all ? null : scope.employeeIds} canAuthorize={u.permissions.has("lunch.authorize")} selfId={u.employee?.id ?? null} />

      <Card>
        <CardHeader title="Estado por colaborador" icon={Activity} subtitle={`${s.total} colaboradores`} />
        <div className="flex flex-wrap gap-2 px-5 pb-4 sm:px-6">
          <a href="?" className={clsx("rounded-full px-3 py-1 text-xs font-medium ring-1", !estado ? "bg-navy text-white ring-navy" : "bg-white text-ink-soft ring-slate-200")}>Todos · {rows.length}</a>
          {ORDER.filter((k) => counts[k]).map((k) => (
            <a key={k} href={`?estado=${k}${f.date !== f.today ? `&fecha=${f.date}` : ""}`} className={clsx("rounded-full px-3 py-1 text-xs font-medium ring-1", estado === k ? "bg-navy text-white ring-navy" : "bg-white text-ink-soft ring-slate-200")}>{LIVE_LABEL[k]} · {counts[k]}</a>
          ))}
        </div>
        {shown.length ? <LiveTable rows={toLiveView(shown)} /> : <EmptyState icon={Users} title="Sin colaboradores en este estado" />}
      </Card>
    </div>
  );
}
