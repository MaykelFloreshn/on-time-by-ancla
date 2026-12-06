import { z } from "zod";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { api, parseBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";

const Body = z.object({ ids: z.array(z.string().uuid()).max(200).optional(), all: z.boolean().optional() });

export const POST = api(async (req) => {
  const u = await requireUser();
  const b = await parseBody(req, Body);
  const base = and(eq(notifications.userId, u.userId), isNull(notifications.readAt));
  if (b.all) await db.update(notifications).set({ readAt: new Date() }).where(base);
  else if (b.ids?.length) await db.update(notifications).set({ readAt: new Date() }).where(and(base, inArray(notifications.id, b.ids)));
  return { ok: true };
});
