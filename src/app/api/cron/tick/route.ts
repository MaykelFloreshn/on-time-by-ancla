import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { runAutomations } from "@/lib/automation";

export const dynamic = "force-dynamic";

/** Ejecuta las automatizaciones. Protegido con CRON_SECRET (header x-cron-secret). */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  const given = req.headers.get("x-cron-secret") ?? "";
  if (!secret || secret.length < 16) return NextResponse.json({ error: "CRON_SECRET no configurado" }, { status: 503 });
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  try {
    const stats = await runAutomations(new Date());
    return NextResponse.json({ ok: true, stats });
  } catch (e) {
    console.error("[cron] Error", e);
    return NextResponse.json({ ok: false, error: "Error ejecutando automatizaciones" }, { status: 500 });
  }
}
