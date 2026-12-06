import { z } from "zod";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { api, parseBody } from "@/lib/api";
import { createSession, hashPassword, verifyPassword } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { getRequestMeta } from "@/lib/request-meta";
import { audit } from "@/lib/audit";
import { getSettings } from "@/lib/settings";

const Body = z.object({
  username: z.string().trim().min(1, "Ingresa tu usuario").max(160),
  password: z.string().min(1, "Ingresa tu contraseña").max(200),
  remember: z.boolean().optional().default(false),
});
// Hash ficticio para igualar tiempos de respuesta cuando el usuario no existe.
let dummyHash: Promise<string> | null = null;
const getDummy = () => (dummyHash ??= hashPassword("ontime-dummy-password-0"));

export const POST = api(async (req) => {
  const meta = await getRequestMeta();
  rateLimit(`login-ip:${meta.ip}`, 30, 5 * 60_000);
  const body = await parseBody(req, Body);
  const ident = body.username.toLowerCase();
  rateLimit(`login-user:${ident}`, 10, 5 * 60_000);
  const settings = await getSettings();

  const [u] = await db
    .select()
    .from(users)
    .where(sql`lower(${users.username}) = ${ident} OR lower(${users.email}) = ${ident}`)
    .limit(1);
  const ok = await verifyPassword(body.password, u?.passwordHash ?? (await getDummy()));
  const generic = new AppError(401, "Usuario o contraseña incorrectos", "INVALID_CREDENTIALS");

  if (!u) {
    await audit({ action: "LOGIN_FAILED", entity: "user", after: { username: ident, reason: "unknown_user" }, meta });
    throw generic;
  }
  if (u.status === "DISABLED") {
    await audit({ actorUserId: u.id, action: "LOGIN_BLOCKED", entity: "user", entityId: u.id, after: { reason: "disabled" }, meta });
    throw new AppError(403, "Tu cuenta está desactivada. Contacta a Recursos Humanos.", "ACCOUNT_DISABLED");
  }
  if (u.status === "LOCKED" || (u.lockedUntil && u.lockedUntil > new Date())) {
    await audit({ actorUserId: u.id, action: "LOGIN_BLOCKED", entity: "user", entityId: u.id, after: { reason: "locked" }, meta });
    throw new AppError(423, "Tu cuenta está bloqueada temporalmente. Inténtalo más tarde o contacta a Recursos Humanos.", "ACCOUNT_LOCKED");
  }
  if (!ok) {
    const fails = u.failedLoginCount + 1;
    const lock = fails >= settings.maxLoginAttempts;
    await db
      .update(users)
      .set({ failedLoginCount: lock ? 0 : fails, lockedUntil: lock ? new Date(Date.now() + settings.lockMinutes * 60_000) : u.lockedUntil })
      .where(eq(users.id, u.id));
    await audit({ actorUserId: u.id, action: lock ? "ACCOUNT_AUTO_LOCKED" : "LOGIN_FAILED", entity: "user", entityId: u.id, after: { attempts: fails }, meta });
    throw generic;
  }
  await db.update(users).set({ failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() }).where(eq(users.id, u.id));
  await createSession(u.id, { persistent: body.remember, ip: meta.ip, userAgent: meta.userAgent, hours: settings.sessionHours, persistentDays: settings.persistentSessionDays });
  await audit({ actorUserId: u.id, action: "LOGIN", entity: "user", entityId: u.id, after: { remember: body.remember }, meta });
  return { ok: true, mustChangePassword: u.mustChangePassword };
});
