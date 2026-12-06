import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { notificationRules } from "@/db/schema";
import { api, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { logChange } from "@/lib/crud";
import { zTime } from "@/lib/validation";
import { ROLE_KEYS } from "@/lib/permissions";

const Body = z.object({
  type: z.string().min(2).max(40),
  enabled: z.boolean().optional(),
  inApp: z.boolean().optional(),
  email: z.boolean().optional(),
  notifyEmployee: z.boolean().optional(),
  notifySupervisor: z.boolean().optional(),
  recipientRoles: z.array(z.enum(ROLE_KEYS)).optional(),
  thresholdMinutes: z.number().int().min(0).max(720).nullable().optional(),
  sendTime: zTime.nullable().optional(),
});

export const PATCH = api(async (req) => {
  const u = await requirePermission("notifications.manage");
  const { type, ...b } = await parseBody(req, Body);
  const [before] = await db.select().from(notificationRules).where(eq(notificationRules.type, type));
  await db.update(notificationRules).set(b).where(eq(notificationRules.type, type));
  await logChange(u, "NOTIFICATION_RULE_UPDATE", "notification_rule", type, before, b);
  return { ok: true };
});
