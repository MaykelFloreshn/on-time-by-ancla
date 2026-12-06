import { notFound } from "next/navigation";
import { and, desc, eq, gte } from "drizzle-orm";
import { CalendarClock, History, AlertTriangle, Coffee, Briefcase } from "lucide-react";
import { db } from "@/db";
import { departments, employees, incidents, lunchExceptions, positions, roles, users, workGroupMembers } from "@/db/schema";
import { pageUser } from "@/lib/page-auth";
import { assertEmployeeAccess } from "@/lib/scope";
import { employeeFormOptions } from "@/lib/employee-options";
import { resolveSchedule, resolveLunchAllowed } from "@/lib/schedule";
import { getSettings } from "@/lib/settings";
import { daysInRange, summarizeDays } from "@/lib/me";
import { Avatar, Badge, Card, CardHeader, EmptyState, KeyValue, PageHeader, StatCard } from "@/components/ui";
import { DaysTable } from "@/components/days-table";
import { addDaysStr, fmtDate, fmtMinutes, localDateOf } from "@/lib/time";
import { INCIDENT_LABEL, INCIDENT_STATUS_LABEL } from "@/lib/reports";
import { EmployeeActions, LunchExceptions, ManualDay } from "./actions";
import { TrendingUp, Timer, Clock } from "lucide-react";

export const dynamic = "force-dynamic";
const MODE = { PRESENCIAL: "Presencial", REMOTO: "Remoto", EXTERNO: "Externo" } as const;
const WT = { TIEMPO_COMPLETO: "Tiempo completo", MEDIO_TIEMPO: "Medio tiempo", POR_TURNOS: "Por turnos", ESPECIAL: "Especial" } as const;

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const u = await pageUser("employees.view");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  try { await assertEmployeeAccess(u, id); } catch { notFound(); }
  const [row] = await db
    .select({ e: employees, user: users, roleKey: roles.key, role: roles.name, dept: departments.name, pos: positions.name })
    .from(employees).innerJoin(users, eq(users.id, employees.userId)).innerJoin(roles, eq(roles.id, users.roleId))
    .leftJoin(departments, eq(departments.id, employees.departmentId)).leftJoin(positions, eq(positions.id, employees.positionId))
    .where(eq(employees.id, id));
  if (!row) notFound();
  const [sup] = row.e.supervisorId ? await db.select({ name: employees.fullName }).from(employees).where(eq(employees.id, row.e.supervisorId)) : [];
  const today = localDateOf(new Date());
  const settings = await getSettings();
  const sched = await resolveSchedule(db, id, today, settings.timezone);
  const lunch = await resolveLunchAllowed(db, id, today, sched, settings);
  const days = await daysInRange(id, addDaysStr(today, -59), today);
  const s = summarizeDays(days.filter((d) => d.workDate >= addDaysStr(today, -29)));
  const incs = await db.select().from(incidents).where(and(eq(incidents.employeeId, id), gte(incidents.workDate, addDaysStr(today, -59)))).orderBy(desc(incidents.workDate)).limit(30);
  const exceptions = await db.select().from(lunchExceptions).where(eq(lunchExceptions.employeeId, id)).orderBy(desc(lunchExceptions.startDate));
  const groups = await db.select({ id: workGroupMembers.workGroupId }).from(workGroupMembers).where(eq(workGroupMembers.employeeId, id));
  const canManage = u.permissions.has("employees.manage");
  const opts = canManage ? await employeeFormOptions(u) : null;
  const locked = row.user.status === "LOCKED" || (row.user.lockedUntil && row.user.lockedUntil > new Date());
  return (
    <div className="animate-fade-up space-y-6">
      <a href="/admin/colaboradores" className="text-sm text-ink-soft hover:text-ink">← Colaboradores</a>
      <PageHeader
        title={<span className="flex items-center gap-4"><Avatar name={row.e.fullName} fileId={row.e.photoFileId} size={56} />{row.e.fullName}</span>}
        subtitle={<span className="flex flex-wrap items-center gap-2">{row.pos ?? "Sin cargo"} · {row.dept ?? "Sin departamento"} {!row.e.active ? <Badge>Inactivo</Badge> : locked ? <Badge tone="red" dot>Cuenta bloqueada</Badge> : <Badge tone="green" dot>Activo</Badge>}</span>}
        actions={opts && (
          <EmployeeActions
            employeeId={id}
            active={row.e.active}
            locked={!!locked}
            isSelf={row.user.id === u.userId}
            canReset={u.permissions.has("users.reset_password")}
            options={opts}
            initial={{ fullName: row.e.fullName, email: row.user.email, username: row.user.username, employeeCode: row.e.employeeCode, phone: row.e.phone ?? "", departmentId: row.e.departmentId ?? "", positionId: row.e.positionId ?? "", supervisorId: row.e.supervisorId ?? "", hireDate: row.e.hireDate, workdayType: row.e.workdayType, workMode: row.e.workMode, allowedModes: row.e.allowedModes, lunchMinutesOverride: row.e.lunchMinutesOverride?.toString() ?? "", roleKey: row.roleKey, workGroupIds: groups.map((g) => g.id) }}
          />
        )}
      />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Jornadas (30 días)" value={s.days} icon={Clock} />
        <StatCard label="Trabajado (30 días)" value={fmtMinutes(s.worked)} icon={TrendingUp} tone="green" />
        <StatCard label="Tardanzas (30 días)" value={s.late} icon={Timer} tone="red" />
        <StatCard label="Horas extra (30 días)" value={fmtMinutes(s.overtime)} icon={CalendarClock} tone="violet" />
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <Card>
          <CardHeader title="Datos laborales" icon={Briefcase} />
          <div className="px-6 pb-6">
            <KeyValue items={[
              { label: "Código", value: row.e.employeeCode }, { label: "Usuario", value: `@${row.user.username}` }, { label: "Correo", value: row.user.email }, { label: "Rol", value: row.role },
              { label: "Supervisor", value: sup?.name ?? "—" }, { label: "Contratación", value: fmtDate(row.e.hireDate, undefined, "d MMM yyyy") }, { label: "Jornada", value: WT[row.e.workdayType] },
              { label: "Modalidad", value: `${MODE[row.e.workMode]}${row.e.allowedModes.length > 1 ? ` (+${row.e.allowedModes.filter((m) => m !== row.e.workMode).map((m) => MODE[m]).join(", ")})` : ""}` },
              { label: "Horario vigente", value: sched.scheduleName ?? "Sin asignar" }, { label: "Hoy", value: sched.isWorkday ? `${sched.startTime}–${sched.endTime}` : "Día libre" },
              { label: "Almuerzo permitido", value: `${lunch.minutes} min (${lunch.source.toLowerCase()})` }, { label: "Último acceso", value: row.user.lastLoginAt ? fmtDate(row.user.lastLoginAt, undefined, "d MMM yyyy, h:mm a") : "Nunca" },
            ]} />
          </div>
        </Card>
        <Card>
          <CardHeader title="Excepciones de almuerzo" icon={Coffee} subtitle="Autorizaciones temporales de duración" />
          <LunchExceptions employeeId={id} canEdit={u.permissions.has("schedules.manage")} items={JSON.parse(JSON.stringify(exceptions))} />
        </Card>
        <Card>
          <CardHeader title="Incidencias recientes" icon={AlertTriangle} action={<a href={`/admin/incidencias?colaborador=${id}`} className="text-xs font-medium text-brand">Ver todas</a>} />
          {incs.length ? (
            <ul className="divide-y divide-slate-100">
              {incs.slice(0, 8).map((i) => (
                <li key={i.id} className="px-6 py-3 text-sm">
                  <div className="flex justify-between gap-2"><span className="font-medium">{INCIDENT_LABEL[i.type]}</span><span className="text-xs text-ink-soft">{i.workDate}</span></div>
                  <div className="text-xs text-ink-soft">{INCIDENT_STATUS_LABEL[i.status]}{i.minutes ? ` · ${i.minutes} min` : ""}</div>
                </li>
              ))}
            </ul>
          ) : <EmptyState icon={AlertTriangle} title="Sin incidencias" />}
        </Card>
      </div>
      <Card>
        <CardHeader title="Historial de asistencia" subtitle="Últimos 60 días · toca una fila para ver o corregir" icon={History} action={u.permissions.has("attendance.correct") && row.user.id !== u.userId ? <ManualDay employeeId={id} defaultMode={row.e.workMode} /> : undefined} />
        {days.length ? <DaysTable rows={JSON.parse(JSON.stringify(days))} /> : <EmptyState icon={History} title="Sin jornadas registradas" />}
      </Card>
    </div>
  );
}
