import { eq } from "drizzle-orm";
import { db } from "@/db";
import { storedFiles } from "@/db/schema";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";
export async function GET() {
  const s = await getSettings();
  if (!s.logoFileId) return new Response(null, { status: 404 });
  const [f] = await db.select().from(storedFiles).where(eq(storedFiles.id, s.logoFileId));
  if (!f) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(f.data), { headers: { "Content-Type": f.mimeType, "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff" } });
}
