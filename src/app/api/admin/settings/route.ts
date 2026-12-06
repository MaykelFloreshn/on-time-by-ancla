import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { companySettings } from "@/db/schema";
import { api, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { logChange } from "@/lib/crud";

const Body = z
  .object({
    companyName: z.string().trim().min(2).max(200),
    productName: z.string().trim().min(2).max(80),
    defaultLunchMinutes: z.number().int().min(0).max(240),
    lunchWarningMinutes: z.number().int().min(0).max(120),
    presencialLocationPolicy: z.enum(["ALLOW", "INCIDENT", "BLOCK"]),
    personalBreakNeedsApproval: z.boolean(),
    entryPendingAlertMinutes: z.number().int().min(0).max(480),
    unclosedDayAlertMinutes: z.number().int().min(0).max(720),
    autoFlagOpenDayHours: z.number().int().min(8).max(72),
    sessionHours: z.number().int().min(1).max(72),
    persistentSessionDays: z.number().int().min(1).max(90),
    maxLoginAttempts: z.number().int().min(3).max(20),
    lockMinutes: z.number().int().min(1).max(1440),
  })
  .partial();

export const PATCH = api(async (req) => {
  const u = await requirePermission("settings.manage");
  const b = await parseBody(req, Body);
  const before = await getSettings();
  await db.update(companySettings).set(b).where(eq(companySettings.id, 1));
  await logChange(u, "SETTINGS_UPDATE", "company_settings", "1", before, b);
  return { ok: true };
});
