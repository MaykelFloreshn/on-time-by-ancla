import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { leaveTypes } from "@/db/schema";
import { api } from "@/lib/api";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const GET = api(async () => {
  await requireUser();
  const rows = await db.select().from(leaveTypes).where(eq(leaveTypes.active, true)).orderBy(asc(leaveTypes.name));
  return { items: rows.map(({ id, code, name, description, approvalLevels, requiresTime, requiresAttachment }) => ({ id, code, name, description, approvalLevels, requiresTime, requiresAttachment })) };
});
