import { and, desc, eq, gte, inArray, lte, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { departments, employees, incidents, users } from "@/db/schema";
import { pageUser } from "@/lib/page-auth";
import { getScope } from "@/lib/scope";
import { filterOptions, parseFilters } from "@/lib/admin-common";
import { INCIDENT_LABEL } from "@/lib/reports";
import { PageHeader } from "@/components/ui";
import { Filters } from "@/components/filters";
import { IncidentsTable, IncidentSelects } from "./table";

export const dynamic = "force-dynamic";
export const metadata = { title: "Incidencias" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const u = await pageUser("incidents.view");
  const sp = await searchParams;
  const scope = await getScope(u);
  const f = parseFilters(sp, 60);
  const c: SQL[] = [gte(incidents.workDate, f.from), lte(incidents.workDate, f.to)];
  if (!scope.all) c.push(inArray(incidents.employeeId, scope.employeeIds.length ? scope.employeeIds : ["00000000-0000-0000-0000-000000000000"]));
  if (f.departmentId) c.push(eq(employees.departmentId, f.departmentId));
  if (f.employeeId) c.push(eq(incidents.employeeId, f.employeeId));
  const status = ["OPEN", "JUSTIFIED", "RESOLVED", "DISMISSED"].includes(sp.estado ?? "") ? sp.estado : sp.estado === "todas" ? undefined : "OPEN";
  if (status) c.push(eq(incidents.status, status as "OPEN"));
  if (sp.tipo && sp.tipo in INCIDENT_LABEL) c.push(eq(incidents.type, sp.tipo as "LATE"));
  const resolver = alias(users, "resolver");
  const rows = await db
    .select({ i: incidents, name: employees.fullName, photo: employees.photoFileId, dept: departments.name, resolvedBy: resolver.username })
    .from(incidents)
    .innerJoin(employees, eq(employees.id, incidents.employeeId))
    .leftJoin(departments, eq(departments.id, employees.departmentId))
    .leftJoin(resolver, eq(resolver.id, incidents.resolvedById))
    .where(and(...c))
    .orderBy(desc(incidents.workDate), desc(incidents.createdAt))
    .limit(500);
  const opts = await filterOptions(scope);
  return (
    <div className="animate-fade-up">
      <PageHeader title="Incidencias" subtitle="Tardanzas, almuerzos excedidos, jornadas sin cerrar, ausencias y ubicación no verificada. Nunca se eliminan: se justifican, resuelven o descartan con motivo." />
      <Filters defaults={{ desde: f.from, hasta: f.to, fecha: f.date }} departments={opts.departments} employees={opts.employees} show={["range", "dept", "emp"]}
        extra={<IncidentSelects status={sp.estado ?? ""} type={sp.tipo ?? ""} />} />
      <IncidentsTable rows={JSON.parse(JSON.stringify(rows))} canManage={u.permissions.has("incidents.manage")} canCorrect={u.permissions.has("attendance.correct")} selfId={u.employee?.id ?? null} labels={INCIDENT_LABEL} />
    </div>
  );
}
