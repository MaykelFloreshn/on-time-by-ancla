import { and, eq, inArray } from "drizzle-orm";
import { ShieldCheck } from "lucide-react";
import { db } from "@/db";
import { attendanceDays, employees, lunchRecords } from "@/db/schema";
import { Card, CardHeader } from "@/components/ui";
import { fmtTime } from "@/lib/time";
import { AuthorizeButton } from "./authorize-button";

/** Almuerzos excedidos del día: se pueden autorizar (el registro original se conserva). */
export async function LunchAuthorize({ date, employeeIds, canAuthorize, selfId }: { scopeAll: boolean; date: string; employeeIds: string[] | null; canAuthorize: boolean; selfId: string | null }) {
  const rows = await db
    .select({ l: lunchRecords, name: employees.fullName, employeeId: employees.id })
    .from(lunchRecords)
    .innerJoin(attendanceDays, eq(attendanceDays.id, lunchRecords.attendanceDayId))
    .innerJoin(employees, eq(employees.id, attendanceDays.employeeId))
    .where(and(eq(attendanceDays.workDate, date), inArray(lunchRecords.status, ["EXCEEDED", "AUTHORIZED"]), employeeIds ? inArray(employees.id, employeeIds.length ? employeeIds : ["00000000-0000-0000-0000-000000000000"]) : undefined));
  if (!rows.length) return null;
  return (
    <Card>
      <CardHeader title="Almuerzos excedidos del día" subtitle="Generan incidencia; nunca sanciones ni descuentos automáticos." icon={ShieldCheck} />
      <ul className="divide-y divide-slate-100">
        {rows.map(({ l, name, employeeId }) => (
          <li key={l.id} className="flex flex-wrap items-center gap-3 px-6 py-3 text-sm">
            <span className="min-w-[180px] flex-1 font-medium">{name}</span>
            <span className="text-ink-soft">{fmtTime(l.startAt)} – {fmtTime(l.endAt)} · {l.usedMinutes} min (permitido {l.allowedMinutes})</span>
            <span className="font-semibold text-rose-600">+{l.excessMinutes} min</span>
            {l.status === "AUTHORIZED" ? <span className="text-xs font-medium text-emerald-700">Autorizado: {l.authorizationNote}</span> : canAuthorize && employeeId !== selfId ? <AuthorizeButton lunchId={l.id} /> : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}
