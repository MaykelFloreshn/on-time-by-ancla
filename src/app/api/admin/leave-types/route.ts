import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { leaveTypes } from "@/db/schema";
import { api, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { logChange } from "@/lib/crud";
import { zUuid, zWorkMode } from "@/lib/validation";

const Fields = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_]{2,40}$/, "Código: letras mayúsculas, números y _"),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).nullable().optional(),
  approvalLevels: z.array(z.enum(["SUPERVISOR", "HR", "MANAGEMENT"])).min(1).max(3),
  requiresTime: z.boolean().optional(),
  requiresAttachment: z.boolean().optional(),
  justifiesAbsence: z.boolean().optional(),
  grantsWorkMode: zWorkMode.nullable().optional(),
  active: z.boolean().optional(),
});

export const POST = api(async (req) => {
  const u = await requirePermission("settings.manage");
  const b = await parseBody(req, Fields);
  const [row] = await db.insert(leaveTypes).values({ ...b, approvalLevels: Array.from(new Set(b.approvalLevels)) }).returning();
  await logChange(u, "LEAVE_TYPE_CREATE", "leave_type", row.id, null, b);
  return { ok: true, id: row.id };
});

export const PATCH = api(async (req) => {
  const u = await requirePermission("settings.manage");
  const { id, ...b } = await parseBody(req, Fields.partial().extend({ id: zUuid }));
  const [before] = await db.select().from(leaveTypes).where(eq(leaveTypes.id, id));
  await db.update(leaveTypes).set({ ...b, ...(b.approvalLevels && { approvalLevels: Array.from(new Set(b.approvalLevels)) }) }).where(eq(leaveTypes.id, id));
  await logChange(u, "LEAVE_TYPE_UPDATE", "leave_type", id, before, b);
  return { ok: true };
});
