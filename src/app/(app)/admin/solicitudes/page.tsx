import clsx from "clsx";
import { and, desc, eq, inArray, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { attendanceDays, breakRecords, correctionRequests, employees, leaveRequests } from "@/db/schema";
import { pageUser } from "@/lib/page-auth";
import { getScope } from "@/lib/scope";
import { canDecideStep } from "@/lib/requests";
import { listCorrections, listLeaveRequests } from "@/lib/requests-query";
import { PageHeader } from "@/components/ui";
import { ApprovalsList, CorrectionsList, BreaksList } from "./lists";

export const dynamic = "force-dynamic";
export const metadata = { title: "Solicitudes" };

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const u = await pageUser(["requests.approve", "attendance.correct", "breaks.review"]);
  const tab = (await searchParams).tab ?? "pendientes";
  const scope = await getScope(u);
  const scoped = (col: typeof leaveRequests.employeeId | typeof correctionRequests.employeeId | typeof attendanceDays.employeeId): SQL | undefined =>
    scope.all ? undefined : inArray(col, scope.employeeIds.length ? scope.employeeIds : ["00000000-0000-0000-0000-000000000000"]);

  const tabs: [string, string, boolean][] = [
    ["pendientes", "Por aprobar", u.permissions.has("requests.approve")],
    ["historial", "Historial", u.permissions.has("requests.approve")],
    ["correcciones", "Correcciones", u.permissions.has("attendance.correct")],
    ["salidas", "Salidas temporales", u.permissions.has("breaks.review")],
  ];
  let content: React.ReactNode = null;
  if (tab === "pendientes" || tab === "historial") {
    const all = await listLeaveRequests(and(tab === "pendientes" ? eq(leaveRequests.status, "PENDING") : undefined, scoped(leaveRequests.employeeId)), 300);
    const rows = [];
    for (const r of all) {
      const step = r.steps.find((s) => s.decision === "PENDING");
      const can = step ? await canDecideStep(u, step.level, r.r.employeeId) : false;
      if (tab === "pendientes" && !can) continue;
      rows.push({ ...r, canDecide: can });
    }
    content = <ApprovalsList rows={JSON.parse(JSON.stringify(rows))} pendingView={tab === "pendientes"} />;
  } else if (tab === "correcciones") {
    const rows = await listCorrections(scoped(correctionRequests.employeeId));
    content = <CorrectionsList rows={JSON.parse(JSON.stringify(rows))} selfId={u.employee?.id ?? null} />;
  } else if (tab === "salidas") {
    const rows = await db
      .select({ b: breakRecords, name: employees.fullName, employeeId: employees.id, workDate: attendanceDays.workDate })
      .from(breakRecords)
      .innerJoin(attendanceDays, eq(attendanceDays.id, breakRecords.attendanceDayId))
      .innerJoin(employees, eq(employees.id, attendanceDays.employeeId))
      .where(and(inArray(breakRecords.authorizationStatus, ["PENDING", "APPROVED", "REJECTED"]), scoped(attendanceDays.employeeId)))
      .orderBy(desc(breakRecords.startAt))
      .limit(150);
    content = <BreaksList rows={JSON.parse(JSON.stringify(rows))} selfId={u.employee?.id ?? null} />;
  }
  return (
    <div className="animate-fade-up">
      <PageHeader title="Solicitudes y aprobaciones" subtitle="Flujo: Colaborador → Supervisor → Recursos Humanos → Gerencia, según el tipo de solicitud." />
      <div className="mb-6 flex gap-1 overflow-x-auto rounded-2xl bg-white p-1.5 shadow-card">
        {tabs.filter((t) => t[2]).map(([k, l]) => <a key={k} href={`?tab=${k}`} className={clsx("whitespace-nowrap rounded-xl px-4 py-2 text-sm font-medium transition", tab === k ? "bg-navy text-white" : "text-ink-soft hover:bg-slate-50")}>{l}</a>)}
      </div>
      {content}
    </div>
  );
}
