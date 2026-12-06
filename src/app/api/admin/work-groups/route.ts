import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { workGroupMembers, workGroups } from "@/db/schema";
import { api, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { logChange } from "@/lib/crud";
import { zUuid } from "@/lib/validation";

const Fields = z.object({ name: z.string().trim().min(2).max(120), description: z.string().trim().max(500).nullable().optional(), memberIds: z.array(zUuid).max(500).optional() });

async function setMembers(id: string, memberIds?: string[]) {
  if (!memberIds) return;
  await db.delete(workGroupMembers).where(eq(workGroupMembers.workGroupId, id));
  if (memberIds.length) await db.insert(workGroupMembers).values(memberIds.map((employeeId) => ({ workGroupId: id, employeeId })));
}

export const POST = api(async (req) => {
  const u = await requirePermission("schedules.manage");
  const { memberIds, ...b } = await parseBody(req, Fields);
  const [row] = await db.insert(workGroups).values(b).returning();
  await setMembers(row.id, memberIds);
  await logChange(u, "WORKGROUP_CREATE", "work_group", row.id, null, { ...b, memberIds });
  return { ok: true, id: row.id };
});

export const PATCH = api(async (req) => {
  const u = await requirePermission("schedules.manage");
  const { id, memberIds, ...b } = await parseBody(req, Fields.partial().extend({ id: zUuid }));
  if (Object.keys(b).length) await db.update(workGroups).set(b).where(eq(workGroups.id, id));
  await setMembers(id, memberIds);
  await logChange(u, "WORKGROUP_UPDATE", "work_group", id, null, { ...b, memberIds });
  return { ok: true };
});
