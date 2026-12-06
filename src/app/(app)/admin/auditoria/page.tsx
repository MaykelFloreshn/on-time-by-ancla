import { and, desc, eq, gte, ilike, lte, type SQL } from "drizzle-orm";
import { ShieldCheck } from "lucide-react";
import { db } from "@/db";
import { auditLogs, users } from "@/db/schema";
import { pageUser } from "@/lib/page-auth";
import { parseFilters } from "@/lib/admin-common";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { startOfLocalDay, addDaysStr, fmtDateTime } from "@/lib/time";

export const dynamic = "force-dynamic";
export const metadata = { title: "Auditoría" };
const LABEL: Record<string, string> = {
  LOGIN: "Inicio de sesión", LOGIN_FAILED: "Intento fallido", LOGIN_BLOCKED: "Acceso bloqueado", ACCOUNT_AUTO_LOCKED: "Bloqueo automático", LOGOUT: "Cierre de sesión", PUNCH: "Marcación",
  ATTENDANCE_CORRECTION: "Corrección de marcación", ATTENDANCE_DAY_DELETE: "Jornada eliminada", DAY_FLAGGED_INCOMPLETE: "Jornada marcada incompleta", PASSWORD_CHANGE: "Cambio de contraseña", PASSWORD_ADMIN_RESET: "Restablecimiento administrativo",
  PASSWORD_RESET: "Recuperación de contraseña", EMPLOYEE_CREATE: "Alta de colaborador", EMPLOYEE_UPDATE: "Edición de colaborador", SETTINGS_UPDATE: "Cambio de configuración", REQUEST_CREATE: "Solicitud creada",
  REQUEST_APPROVE: "Solicitud aprobada", REQUEST_REJECT: "Solicitud rechazada", CORRECTION_APPROVE: "Corrección aprobada", LUNCH_AUTHORIZE: "Autorización de almuerzo", REPORT_EXPORT: "Exportación de reporte",
};

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await pageUser("audit.view");
  const sp = await searchParams;
  const f = parseFilters(sp, 7);
  const c: SQL[] = [gte(auditLogs.createdAt, startOfLocalDay(f.from)), lte(auditLogs.createdAt, startOfLocalDay(addDaysStr(f.to, 1)))];
  if (sp.accion) c.push(eq(auditLogs.action, sp.accion));
  if (sp.usuario) c.push(ilike(users.username, `%${sp.usuario}%`));
  const rows = await db.select({ a: auditLogs, username: users.username }).from(auditLogs).leftJoin(users, eq(users.id, auditLogs.actorUserId)).where(and(...c)).orderBy(desc(auditLogs.createdAt)).limit(400);
  const actions = await db.selectDistinct({ a: auditLogs.action }).from(auditLogs).orderBy(auditLogs.action);
  return (
    <div className="animate-fade-up">
      <PageHeader title="Auditoría" subtitle="Bitácora inmutable de accesos, marcaciones, correcciones, autorizaciones y cambios administrativos." />
      <form className="mb-6 flex flex-wrap items-center gap-2 rounded-2xl bg-white p-2.5 shadow-card">
        <input type="date" name="desde" defaultValue={f.from} className="input h-9 w-auto text-[13px]" />
        <input type="date" name="hasta" defaultValue={f.to} className="input h-9 w-auto text-[13px]" />
        <select name="accion" defaultValue={sp.accion ?? ""} className="input h-9 w-auto py-1.5 text-[13px]"><option value="">Todas las acciones</option>{actions.map((x) => <option key={x.a} value={x.a}>{LABEL[x.a] ?? x.a}</option>)}</select>
        <input name="usuario" defaultValue={sp.usuario} placeholder="Usuario" className="input h-9 w-40 text-[13px]" />
        <button className="h-9 rounded-xl bg-navy px-4 text-[13px] font-medium text-white">Filtrar</button>
      </form>
      <Card>
        {rows.length ? (
          <ul className="divide-y divide-slate-100">
            {rows.map(({ a, username }) => (
              <li key={a.id}>
                <details className="group px-6 py-3">
                  <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                    <span className="w-36 shrink-0 tabular-nums text-ink-soft">{fmtDateTime(a.createdAt)}</span>
                    <span className="w-52 shrink-0 font-medium">{LABEL[a.action] ?? a.action}</span>
                    <span className="flex-1 text-ink-soft">{username ? `@${username}` : "Sistema"}{a.entity ? ` · ${a.entity}` : ""}</span>
                    <span className="text-xs text-ink-faint">{a.ip ?? ""}</span>
                  </summary>
                  <div className="mt-3 grid gap-3 lg:grid-cols-2">
                    {a.before != null && <pre className="overflow-x-auto rounded-xl bg-slate-50 p-3 text-[11px] leading-relaxed text-ink-soft"><b className="text-ink">Antes</b>{"\n"}{JSON.stringify(a.before, null, 2)}</pre>}
                    {a.after != null && <pre className="overflow-x-auto rounded-xl bg-slate-50 p-3 text-[11px] leading-relaxed text-ink-soft"><b className="text-ink">Después</b>{"\n"}{JSON.stringify(a.after, null, 2)}</pre>}
                    <div className="text-xs text-ink-faint lg:col-span-2">ID entidad: {a.entityId ?? "—"} · {a.userAgent ?? ""}</div>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        ) : <EmptyState icon={ShieldCheck} title="Sin registros para estos filtros" />}
      </Card>
    </div>
  );
}
