import { redirect } from "next/navigation";
import { and, eq, gte, lte } from "drizzle-orm";
import { CalendarDays, Clock3, Coffee, Timer, TrendingUp, AlertCircle, Briefcase, Building2, MapPin } from "lucide-react";
import { db } from "@/db";
import { attendanceDays } from "@/db/schema";
import { pageUser } from "@/lib/page-auth";
import { todaySnapshot } from "@/lib/attendance/snapshot";
import { PunchModule, type Snapshot } from "@/components/punch-module";
import { Card, CardHeader, EmptyState, KeyValue } from "@/components/ui";
import { Timeline } from "@/components/timeline";
import { fmtDate, fmtMinutes, greeting, localDateOf, startOfWeekStr, addDaysStr } from "@/lib/time";

export const dynamic = "force-dynamic";
export const metadata = { title: "Inicio" };

const MODE = { PRESENCIAL: "Presencial", REMOTO: "Remoto", EXTERNO: "Externo" } as const;
const LUNCH_SRC: Record<string, string> = { EXCEPCION: "excepción autorizada", INDIVIDUAL: "individual", DEPARTAMENTO: "por departamento", HORARIO: "según horario", EMPRESA: "general" };

export default async function Home({ searchParams }: { searchParams: Promise<{ denegado?: string }> }) {
  const u = await pageUser();
  if (!u.employee) {
    if (u.permissions.has("dashboard.view")) redirect("/admin");
    return <EmptyState icon={AlertCircle} title="Tu usuario no tiene perfil de colaborador" text="Contacta a Recursos Humanos." />;
  }
  const sp = await searchParams;
  const now = new Date();
  const snap = (await todaySnapshot(u.employee.id, now)) as Snapshot & { lunchSource: string };
  const weekStart = startOfWeekStr(localDateOf(now));
  const week = await db
    .select()
    .from(attendanceDays)
    .where(and(eq(attendanceDays.employeeId, u.employee.id), gte(attendanceDays.workDate, weekStart), lte(attendanceDays.workDate, addDaysStr(weekStart, 6))));
  const weekWorked = week.reduce((s, d) => s + d.workedMinutes, 0);
  const weekLate = week.filter((d) => d.lateMinutes > 0).length;
  const first = u.employee.fullName.split(" ")[0];

  return (
    <div className="animate-fade-up">
      {sp.denegado && (
        <div className="mb-4 flex items-center gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-100">
          <AlertCircle className="h-4 w-4" /> No tienes permiso para acceder a esa sección.
        </div>
      )}
      <div className="mb-6 flex flex-col gap-1 sm:mb-8">
        <div className="text-sm text-ink-soft first-letter:uppercase">{fmtDate(now)}</div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-[30px]">
          {greeting(now)}, {first}
        </h1>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-6">
          <PunchModule initial={snap} assignedMode={u.employee.workMode} hasConsent={!!u.employee.locationConsentAt} />

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="card p-5">
              <div className="flex items-center gap-2 text-xs font-medium text-ink-soft"><TrendingUp className="h-4 w-4 text-brand" /> Esta semana</div>
              <div className="mt-2 text-2xl font-semibold tabular-nums">{fmtMinutes(weekWorked)}</div>
              <div className="text-xs text-ink-faint">{week.length} {week.length === 1 ? "jornada" : "jornadas"} registradas</div>
            </div>
            <div className="card p-5">
              <div className="flex items-center gap-2 text-xs font-medium text-ink-soft"><Timer className="h-4 w-4 text-amber-500" /> Tardanzas (semana)</div>
              <div className="mt-2 text-2xl font-semibold tabular-nums">{weekLate}</div>
              <div className="text-xs text-ink-faint">Tolerancia según tu horario</div>
            </div>
            <div className="card p-5">
              <div className="flex items-center gap-2 text-xs font-medium text-ink-soft"><Coffee className="h-4 w-4 text-emerald-600" /> Almuerzo flexible</div>
              <div className="mt-2 text-2xl font-semibold tabular-nums">{fmtMinutes(snap.lunchAllowedMinutes)}</div>
              <div className="text-xs text-ink-faint">Duración {LUNCH_SRC[snap.lunchSource] ?? ""} · a la hora que prefieras</div>
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Mi información" icon={Briefcase} />
            <div className="px-5 pb-5 sm:px-6">
              <KeyValue
                items={[
                  { label: "Departamento", value: u.employee.departmentName ?? "—" },
                  { label: "Cargo", value: u.employee.positionName ?? "—" },
                  { label: "Modalidad asignada", value: MODE[u.employee.workMode] },
                  { label: "Horario", value: snap.schedule.isWorkday ? `${snap.schedule.startTime} – ${snap.schedule.endTime}` : "Día libre" },
                ]}
              />
            </div>
          </Card>
          <Card>
            <CardHeader title="Movimientos de hoy" icon={Clock3} subtitle={snap.events.length ? `${snap.events.length} registro(s)` : undefined} />
            <div className="px-5 pb-5 sm:px-6">
              {snap.events.length ? (
                <Timeline events={snap.events} />
              ) : (
                <EmptyState icon={CalendarDays} title="Aún no hay movimientos" text="Marca tu entrada para comenzar tu jornada." />
              )}
            </div>
          </Card>
          {snap.external && (
            <Card>
              <CardHeader title="Actividad externa" icon={MapPin} />
              <div className="px-5 pb-5 text-sm sm:px-6">
                <div className="font-medium">{snap.external.activityType}</div>
                <div className="text-ink-soft">{[snap.external.client, snap.external.project].filter(Boolean).join(" · ")}</div>
                <p className="mt-2 text-ink-soft">{snap.external.description}</p>
              </div>
            </Card>
          )}
          {!snap.schedule.scheduleName && (
            <div className="flex items-start gap-2 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-100">
              <Building2 className="mt-0.5 h-4 w-4 shrink-0" /> No tienes un horario asignado. Recursos Humanos debe asignarte uno para calcular tardanzas y horas extra.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
