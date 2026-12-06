import { eq } from "drizzle-orm";
import { db } from "@/db";
import { storedFiles } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { assertEmployeeAccess } from "@/lib/scope";
import { AppError } from "@/lib/errors";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("No encontrado", { status: 404 });
  try {
    const u = await requireUser({ allowPasswordChange: true });
    const [f] = await db.select().from(storedFiles).where(eq(storedFiles.id, id));
    if (!f) return new Response("No encontrado", { status: 404 });
    if (!f.isPublic && f.uploadedById !== u.userId) {
      if (!f.ownerEmployeeId) return new Response("Prohibido", { status: 403 });
      await assertEmployeeAccess(u, f.ownerEmployeeId);
    }
    return new Response(new Uint8Array(f.data), {
      headers: {
        "Content-Type": f.mimeType,
        "Content-Length": String(f.sizeBytes),
        "Cache-Control": "private, max-age=300",
        "Content-Disposition": `${f.mimeType === "application/pdf" ? "attachment" : "inline"}; filename="${encodeURIComponent(f.filename)}"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    if (e instanceof AppError) return new Response(e.message, { status: e.status });
    throw e;
  }
}
