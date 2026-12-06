import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { scheduleAssignments } from "@/db/schema";
import { api, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { logChange } from "@/lib/crud";
import { badRequest } from "@/lib/errors";
import { zDate, zUuid } from "@/lib/validation";

const Fields = z.object({
  scheduleId: zUuid,
  target: z.enum(["employee", "department", "workGroup"]),
  targetId: zUuid,
  startDate: zDate,
  endDate: zDate.nullable().optional(),
});

export const POST = api(async (req) => {
  const u = await requirePermission("schedules.manage");
  const b = await parseBody(req, Fields);
  if (b.endDate && b.endDate < b.startDate) throw badRequest("La fecha final no puede ser anterior a la inicial");
  const [row] = await db
    .insert(scheduleAssignments)
    .values({
      scheduleId: b.scheduleId,
      employeeId: b.target === "employee" ? b.targetId : null,
      departmentId: b.target === "department" ? b.targetId : null,
      workGroupId: b.target === "workGroup" ? b.targetId : null,
      startDate: b.startDate,
      endDate: b.endDate ?? null,
    })
    .returning();
  await logChange(u, "SCHEDULE_ASSIGN", "schedule_assignment", row.id, null, b);
  return { ok: true, id: row.id };
});

export const DELETE = api(async (req) => {
  const u = await requirePermission("schedules.manage");
  const { id } = await parseBody(req, z.object({ id: zUuid }));
  const [row] = await db.delete(scheduleAssignments).where(eq(scheduleAssignments.id, id)).returning();
  await logChange(u, "SCHEDULE_UNASSIGN", "schedule_assignment", id, row, null);
  return { ok: true };
});
