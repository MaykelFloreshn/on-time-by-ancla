import { and, asc, desc, eq, inArray, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { approvals, correctionRequests, departments, employees, leaveRequests, leaveTypes, storedFiles, users, attendanceDays } from "@/db/schema";

export async function listLeaveRequests(where: SQL | undefined, limit = 200) {
  const rows = await db
    .select({ r: leaveRequests, type: leaveTypes.name, code: leaveTypes.code, name: employees.fullName, photo: employees.photoFileId, dept: departments.name, file: storedFiles.filename })
    .from(leaveRequests)
    .innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.leaveTypeId))
    .innerJoin(employees, eq(employees.id, leaveRequests.employeeId))
    .leftJoin(departments, eq(departments.id, employees.departmentId))
    .leftJoin(storedFiles, eq(storedFiles.id, leaveRequests.attachmentFileId))
    .where(where)
    .orderBy(desc(leaveRequests.createdAt))
    .limit(limit);
  const ids = rows.map((x) => x.r.id);
  const steps = ids.length
    ? await db.select({ a: approvals, by: users.username }).from(approvals).leftJoin(users, eq(users.id, approvals.decidedById)).where(inArray(approvals.requestId, ids)).orderBy(asc(approvals.stepOrder))
    : [];
  return rows.map((x) => ({ ...x, steps: steps.filter((s) => s.a.requestId === x.r.id).map((s) => ({ ...s.a, by: s.by })) }));
}

export async function listCorrections(where: SQL | undefined) {
  return db
    .select({ c: correctionRequests, name: employees.fullName, workDate: attendanceDays.workDate })
    .from(correctionRequests)
    .innerJoin(employees, eq(employees.id, correctionRequests.employeeId))
    .innerJoin(attendanceDays, eq(attendanceDays.id, correctionRequests.attendanceDayId))
    .where(where)
    .orderBy(desc(correctionRequests.createdAt))
    .limit(200);
}
export { and, eq };
