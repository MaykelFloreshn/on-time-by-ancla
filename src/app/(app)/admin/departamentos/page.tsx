import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { departments, employees, positions } from "@/db/schema";
import { pageUser } from "@/lib/page-auth";
import { PageHeader } from "@/components/ui";
import { DepartmentsBoard } from "./board";

export const dynamic = "force-dynamic";
export const metadata = { title: "Departamentos" };

export default async function Page() {
  await pageUser("departments.manage");
  const deps = await db
    .select({ d: departments, n: sql<number>`(select count(*)::int from ${employees} where ${employees.departmentId} = ${departments.id} and ${employees.active})` })
    .from(departments)
    .orderBy(asc(departments.name));
  const pos = await db.select({ p: positions, n: sql<number>`(select count(*)::int from ${employees} where ${employees.positionId} = ${positions.id} and ${employees.active})` }).from(positions).orderBy(asc(positions.name));
  void eq;
  return (
    <div className="animate-fade-up">
      <PageHeader title="Departamentos y cargos" subtitle="La duración de almuerzo por departamento reemplaza la del horario (salvo excepción o duración individual)." />
      <DepartmentsBoard deps={JSON.parse(JSON.stringify(deps))} positions={JSON.parse(JSON.stringify(pos))} />
    </div>
  );
}
