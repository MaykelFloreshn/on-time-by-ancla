import { z } from "zod";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { passwordResetTokens, users } from "@/db/schema";
import { api, parseBody } from "@/lib/api";
import { hashToken, newToken } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { getRequestMeta } from "@/lib/request-meta";
import { emailConfigured, sendEmail } from "@/lib/notifications/email";
import { audit } from "@/lib/audit";

const Body = z.object({ identifier: z.string().trim().min(1).max(160) });

/** Respuesta genérica: no revela si el usuario existe. Sin SMTP configurado se indica contactar a RR. HH. */
export const POST = api(async (req) => {
  const meta = await getRequestMeta();
  rateLimit(`forgot:${meta.ip}`, 5, 15 * 60_000);
  const { identifier } = await parseBody(req, Body);
  if (!emailConfigured()) return { ok: true, emailEnabled: false };
  const ident = identifier.toLowerCase();
  const [u] = await db.select().from(users).where(sql`lower(${users.username}) = ${ident} OR lower(${users.email}) = ${ident}`).limit(1);
  if (u && u.status === "ACTIVE") {
    const token = newToken();
    await db.insert(passwordResetTokens).values({ tokenHash: hashToken(token), userId: u.id, expiresAt: new Date(Date.now() + 60 * 60_000) });
    const base = process.env.APP_URL ?? "";
    await sendEmail(
      u.email,
      "ON TIME by Ancla — Recuperación de contraseña",
      `Recibimos una solicitud para restablecer tu contraseña.\n\nAbre este enlace (válido por 60 minutos):\n${base}/restablecer?token=${token}\n\nSi no fuiste tú, ignora este mensaje.`,
    );
    await audit({ actorUserId: u.id, action: "PASSWORD_RESET_REQUESTED", entity: "user", entityId: u.id, meta });
  }
  return { ok: true, emailEnabled: true };
});
