import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { departments } from "@/db/schema";
import { api, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { logChange } from "@/lib/crud";
import { notFound } from "@/lib/errors";
import { zUuid } from "@/lib/validation";

const Fields = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).nullable().optional(),
  lunchMinutes: z.number().int().min(0).max(240).nullable().optional(),
  active: z.boolean().optional(),
});

export const POST = api(async (req) => {
  const u = await requirePermission("departments.manage");
  const b = await parseBody(req, Fields);
  const [row] = await db.insert(departments).values(b).returning();
  await logChange(u, "DEPARTMENT_CREATE", "department", row.id, null, b);
  return { ok: true, id: row.id };
});

export const PATCH = api(async (req) => {
  const u = await requirePermission("departments.manage");
  const b = await parseBody(req, Fields.partial().extend({ id: zUuid }));
  const [before] = await db.select().from(departments).where(eq(departments.id, b.id));
  if (!before) throw notFound();
  const { id, ...rest } = b;
  await db.update(departments).set(rest).where(eq(departments.id, id));
  await logChange(u, "DEPARTMENT_UPDATE", "department", id, before, rest);
  return { ok: true };
});
