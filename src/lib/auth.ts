/**
 * Autenticación con sesiones en base de datos.
 * - Token aleatorio de 256 bits en cookie httpOnly + Secure + SameSite=Lax.
 * - En BD solo se guarda el SHA-256 del token.
 * - Contraseñas con bcrypt (costo 12).
 */
import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { employees, permissions, rolePermissions, roles, sessions, users, departments, positions } from "@/db/schema";
import { forbidden, unauthorized } from "./errors";
import type { PermissionKey, RoleKey } from "./permissions";

export const SESSION_COOKIE = "ot_session";
const BCRYPT_COST = 12;

export function hashToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}
export function newToken() {
  return crypto.randomBytes(32).toString("base64url");
}
export async function hashPassword(pw: string) {
  return bcrypt.hash(pw, BCRYPT_COST);
}
export async function verifyPassword(pw: string, hash: string) {
  return bcrypt.compare(pw, hash);
}

/** Política de contraseñas: mínimo 10 caracteres, letras y números. */
export function passwordPolicyError(pw: string): string | null {
  if (pw.length < 10) return "La contraseña debe tener al menos 10 caracteres.";
  if (pw.length > 128) return "La contraseña es demasiado larga.";
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return "La contraseña debe incluir letras y números.";
  return null;
}

/** Contraseña temporal legible (sin caracteres ambiguos). */
export function generateTempPassword(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.randomBytes(14);
  let out = "";
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out.slice(0, 4) + "-" + out.slice(4, 8) + "-" + out.slice(8, 12) + "9a";
}

export type SessionUser = {
  sessionId: string;
  userId: string;
  username: string;
  email: string;
  mustChangePassword: boolean;
  role: { id: string; key: RoleKey; name: string; rank: number };
  permissions: Set<PermissionKey>;
  employee: {
    id: string;
    fullName: string;
    employeeCode: string;
    photoFileId: string | null;
    departmentId: string | null;
    departmentName: string | null;
    positionName: string | null;
    workMode: "PRESENCIAL" | "REMOTO" | "EXTERNO";
    allowedModes: ("PRESENCIAL" | "REMOTO" | "EXTERNO")[];
    supervisorId: string | null;
    locationConsentAt: Date | null;
  } | null;
};

export async function createSession(userId: string, opts: { persistent: boolean; ip: string | null; userAgent: string | null; hours: number; persistentDays: number }) {
  const token = newToken();
  const ttlMs = opts.persistent ? opts.persistentDays * 86400_000 : opts.hours * 3600_000;
  const expiresAt = new Date(Date.now() + ttlMs);
  await db.insert(sessions).values({
    tokenHash: hashToken(token),
    userId,
    expiresAt,
    ip: opts.ip,
    userAgent: opts.userAgent,
    persistent: opts.persistent,
  });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "true",
    sameSite: "lax",
    path: "/",
    ...(opts.persistent ? { expires: expiresAt } : {}),
  });
  return { token, expiresAt };
}

export async function destroyCurrentSession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    await db.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.tokenHash, hashToken(token)));
  }
  jar.delete(SESSION_COOKIE);
}

async function loadSession(token: string): Promise<SessionUser | null> {
  const now = new Date();
  const rows = await db
    .select({
      sessionId: sessions.id,
      lastSeenAt: sessions.lastSeenAt,
      user: users,
      role: roles,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .innerJoin(roles, eq(roles.id, users.roleId))
    .where(and(eq(sessions.tokenHash, hashToken(token)), isNull(sessions.revokedAt), gt(sessions.expiresAt, now)))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  if (row.user.status !== "ACTIVE") return null;

  // Actualiza "última actividad" como máximo una vez por minuto.
  if (now.getTime() - row.lastSeenAt.getTime() > 60_000) {
    await db.update(sessions).set({ lastSeenAt: now }).where(eq(sessions.id, row.sessionId));
  }

  return buildSessionUser(row.user, row.role, row.sessionId);
}

/** Construye el usuario de sesión (rol, permisos y perfil de colaborador) a partir de la BD. */
export async function buildSessionUser(
  user: typeof users.$inferSelect,
  role: typeof roles.$inferSelect,
  sessionId: string,
): Promise<SessionUser> {
  const row = { user, role };
  const perms = await db
    .select({ key: permissions.key })
    .from(rolePermissions)
    .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
    .where(eq(rolePermissions.roleId, row.role.id));

  const emp = await db
    .select({
      id: employees.id,
      fullName: employees.fullName,
      employeeCode: employees.employeeCode,
      photoFileId: employees.photoFileId,
      departmentId: employees.departmentId,
      departmentName: departments.name,
      positionName: positions.name,
      workMode: employees.workMode,
      allowedModes: employees.allowedModes,
      supervisorId: employees.supervisorId,
      locationConsentAt: employees.locationConsentAt,
      active: employees.active,
    })
    .from(employees)
    .leftJoin(departments, eq(departments.id, employees.departmentId))
    .leftJoin(positions, eq(positions.id, employees.positionId))
    .where(eq(employees.userId, row.user.id))
    .limit(1);

  const e = emp[0];
  return {
    sessionId,
    userId: row.user.id,
    username: row.user.username,
    email: row.user.email,
    mustChangePassword: row.user.mustChangePassword,
    role: { id: row.role.id, key: row.role.key as RoleKey, name: row.role.name, rank: row.role.rank },
    permissions: new Set(perms.map((p) => p.key as PermissionKey)),
    employee: e && e.active ? { ...e } : null,
  };
}

/** Usuario de la sesión actual (memoizado por request). */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token || token.length > 200) return null;
  return loadSession(token);
});

export async function requireUser(opts: { allowPasswordChange?: boolean } = {}): Promise<SessionUser> {
  const u = await getCurrentUser();
  if (!u) throw unauthorized();
  if (u.mustChangePassword && !opts.allowPasswordChange) throw forbidden("Debes cambiar tu contraseña antes de continuar");
  return u;
}

export function can(u: SessionUser, p: PermissionKey) {
  return u.permissions.has(p);
}

export async function requirePermission(p: PermissionKey | PermissionKey[]): Promise<SessionUser> {
  const u = await requireUser();
  const list = Array.isArray(p) ? p : [p];
  if (!list.some((x) => u.permissions.has(x))) throw forbidden();
  return u;
}

export async function revokeAllSessions(userId: string, exceptSessionId?: string) {
  await db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(sessions.userId, userId),
        isNull(sessions.revokedAt),
        exceptSessionId ? sql`${sessions.id} <> ${exceptSessionId}` : undefined,
      ),
    );
}
