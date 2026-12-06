import { db, type DbOrTx } from "@/db";
import { companySettings, type CompanySettings } from "@/db/schema";
import { eq } from "drizzle-orm";

export async function getSettings(tx: DbOrTx = db): Promise<CompanySettings> {
  const row = await tx.query.companySettings.findFirst({ where: eq(companySettings.id, 1) });
  if (row) return row;
  const [created] = await tx.insert(companySettings).values({ id: 1 }).onConflictDoNothing().returning();
  return created ?? (await tx.query.companySettings.findFirst({ where: eq(companySettings.id, 1) }))!;
}
