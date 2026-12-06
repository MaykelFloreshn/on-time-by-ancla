import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { scheduleDays, schedules } from "@/db/schema";
import { api, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { logChange } from "@/lib/crud";
import { badRequest, notFound } from "@/lib/errors";
import { zTime, zUuid } from "@/lib/validation";

const Day = z.object({ weekday: z.number().int().min(0).max(6), isWorkday: z.boolean(), startTime: zTime.nullable().optional(), endTime: zTime.nullable().optional(), includesLunch: z.boolean().optional() });
const Fields = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).nullable().optional(),
  toleranceMinutes: z.number().int().min(0).max(240),
  lunchMinutes: z.number().int().min(0).max(240),
  isSpecial: z.boolean().optional(),
  active: z.boolean().optional(),
  days: z.array(Day).length(7),
});

function validateDays(days: z.infer<typeof Day>[]) {
  const seen = new Set(days.map((d) => d.weekday));
  if (seen.size !== 7) throw badRequest("Debes definir los 7 días de la semana");
  for (const d of days) if (d.isWorkday && (!d.startTime || !d.endTime)) throw badRequest("Los días laborales requieren hora de entrada y salida");
}

async function saveDays(scheduleId: string, days: z.infer<typeof Day>[]) {
  for (const d of days) {
    const v = { isWorkday: d.isWorkday, startTime: d.isWorkday ? d.startTime ?? null : null, endTime: d.isWorkday ? d.endTime ?? null : null, includesLunch: d.includesLunch ?? true };
    await db.insert(scheduleDays).values({ scheduleId, weekday: d.weekday, ...v }).onConflictDoUpdate({ target: [scheduleDays.scheduleId, scheduleDays.weekday], set: v });
  }
}

export const POST = api(async (req) => {
  const u = await requirePermission("schedules.manage");
  const b = await parseBody(req, Fields);
  validateDays(b.days);
  const { days, ...rest } = b;
  const [row] = await db.insert(schedules).values(rest).returning();
  await saveDays(row.id, days);
  await logChange(u, "SCHEDULE_CREATE", "schedule", row.id, null, b);
  return { ok: true, id: row.id };
});

export const PATCH = api(async (req) => {
  const u = await requirePermission("schedules.manage");
  const b = await parseBody(req, Fields.partial().extend({ id: zUuid }));
  const [before] = await db.select().from(schedules).where(eq(schedules.id, b.id));
  if (!before) throw notFound();
  const beforeDays = await db.select().from(scheduleDays).where(eq(scheduleDays.scheduleId, b.id));
  const { id, days, ...rest } = b;
  if (Object.keys(rest).length) await db.update(schedules).set(rest).where(eq(schedules.id, id));
  if (days) {
    validateDays(days);
    await saveDays(id, days);
  }
  await logChange(u, "SCHEDULE_UPDATE", "schedule", id, { ...before, days: beforeDays }, b);
  return { ok: true };
});
