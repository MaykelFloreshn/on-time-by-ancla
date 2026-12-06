import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { positions } from "@/db/schema";
import { api, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { logChange } from "@/lib/crud";
import { notFound } from "@/lib/errors";
import { zUuid } from "@/lib/validation";

const Fields = z.object({ name: z.string().trim().min(2).max(120), departmentId: zUuid.nullable().optional(), active: z.boolean().optional() });

export const POST = api(async (req) => {
  const u = await requirePermission("departments.manage");
  const b = await parseBody(req, Fields);
  const [row] = await db.insert(positions).values(b).returning();
  await logChange(u, "POSITION_CREATE", "position", row.id, null, b);
  return { ok: true, id: row.id };
});

export const PATCH = api(async (req) => {
  const u = await requirePermission("departments.manage");
  const b = await parseBody(req, Fields.partial().extend({ id: zUuid }));
  const [before] = await db.select().from(positions).where(eq(positions.id, b.id));
  if (!before) throw notFound();
  const { id, ...rest } = b;
  await db.update(positions).set(rest).where(eq(positions.id, id));
  await logChange(u, "POSITION_UPDATE", "position", id, before, rest);
  return { ok: true };
});
