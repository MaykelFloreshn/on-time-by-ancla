import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { lunchExceptions } from "@/db/schema";
import { api, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { getRequestMeta } from "@/lib/request-meta";
import { badRequest } from "@/lib/errors";
import { zDate, zText, zUuid } from "@/lib/validation";

const Body = z.object({ startDate: zDate, endDate: zDate, minutes: z.number().int().min(0).max(480), reason: zText(300, 3) });
const Del = z.object({ exceptionId: zUuid });

export const POST = api(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const u = await requirePermission("schedules.manage");
  const employeeId = zUuid.parse((await ctx.params).id);
  const b = await parseBody(req, Body);
  if (b.endDate < b.startDate) throw badRequest("La fecha final no puede ser anterior a la inicial");
  const [row] = await db.insert(lunchExceptions).values({ ...b, employeeId, createdById: u.userId }).returning();
  await audit({ actorUserId: u.userId, action: "LUNCH_EXCEPTION_CREATE", entity: "lunch_exception", entityId: row.id, after: { employeeId, ...b }, meta: await getRequestMeta() });
  return { ok: true, id: row.id };
});

export const DELETE = api(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const u = await requirePermission("schedules.manage");
  const employeeId = zUuid.parse((await ctx.params).id);
  const { exceptionId } = await parseBody(req, Del);
  const [row] = await db.delete(lunchExceptions).where(and(eq(lunchExceptions.id, exceptionId), eq(lunchExceptions.employeeId, employeeId))).returning();
  await audit({ actorUserId: u.userId, action: "LUNCH_EXCEPTION_DELETE", entity: "lunch_exception", entityId: exceptionId, before: row, meta: await getRequestMeta() });
  return { ok: true };
});
