import { and, asc, desc, eq, gte, lte } from "drizzle-orm";
import { db } from "@/db";
import { attendanceDays, incidents, leaveRequests, leaveTypes } from "@/db/schema";

export async function daysInRange(employeeId: string, from: string, to: string) {
  return db.select().from(attendanceDays).where(and(eq(attendanceDays.employeeId, employeeId), gte(attendanceDays.workDate, from), lte(attendanceDays.workDate, to))).orderBy(desc(attendanceDays.workDate));
}
export async function leavesInRange(employeeId: string, from: string, to: string) {
  return db
    .select({ r: leaveRequests, name: leaveTypes.name, justifies: leaveTypes.justifiesAbsence, code: leaveTypes.code })
    .from(leaveRequests)
    .innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.leaveTypeId))
    .where(and(eq(leaveRequests.employeeId, employeeId), lte(leaveRequests.startDate, to), gte(leaveRequests.endDate, from)))
    .orderBy(asc(leaveRequests.startDate));
}
export async function incidentsInRange(employeeId: string, from: string, to: string) {
  return db.select().from(incidents).where(and(eq(incidents.employeeId, employeeId), gte(incidents.workDate, from), lte(incidents.workDate, to))).orderBy(desc(incidents.workDate));
}
export function summarizeDays(days: (typeof attendanceDays.$inferSelect)[]) {
  return {
    days: days.length,
    worked: days.reduce((s, d) => s + d.workedMinutes, 0),
    lunch: days.reduce((s, d) => s + d.lunchMinutes, 0),
    late: days.filter((d) => d.lateMinutes > 0).length,
    lateMinutes: days.reduce((s, d) => s + d.lateMinutes, 0),
    overtime: days.reduce((s, d) => s + d.overtimeMinutes, 0),
    incomplete: days.filter((d) => d.status === "INCOMPLETE").length,
  };
}
