import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { departments, employees, scheduleAssignments, scheduleDays, schedules, workGroupMembers, workGroups } from "@/db/schema";
import { pageUser } from "@/lib/page-auth";
import { PageHeader } from "@/components/ui";
import { SchedulesBoard } from "./board";

export const dynamic = "force-dynamic";
export const metadata = { title: "Horarios" };

export default async function Page() {
  await pageUser("schedules.manage");
  const [sch, days, asg, deps, emps, groups, members] = await Promise.all([
    db.select().from(schedules).orderBy(asc(schedules.name)),
    db.select().from(scheduleDays).orderBy(asc(scheduleDays.weekday)),
    db.select().from(scheduleAssignments).orderBy(desc(scheduleAssignments.startDate)),
    db.select({ id: departments.id, name: departments.name }).from(departments).orderBy(asc(departments.name)),
    db.select({ id: employees.id, name: employees.fullName }).from(employees).where(eq(employees.active, true)).orderBy(asc(employees.fullName)),
    db.select().from(workGroups).orderBy(asc(workGroups.name)),
    db.select().from(workGroupMembers),
  ]);
  const data = {
    schedules: sch.map((s) => ({ ...s, days: days.filter((d) => d.scheduleId === s.id) })),
    assignments: asg,
    departments: deps,
    employees: emps,
    groups: groups.map((g) => ({ ...g, memberIds: members.filter((m) => m.workGroupId === g.id).map((m) => m.employeeId) })),
  };
  return (
    <div className="animate-fade-up">
      <PageHeader title="Horarios" subtitle="Define horarios, días laborales, tolerancia y almuerzo flexible. Asígnalos por colaborador, departamento o grupo de trabajo (prioridad en ese orden)." />
      <SchedulesBoard data={JSON.parse(JSON.stringify(data))} />
    </div>
  );
}
