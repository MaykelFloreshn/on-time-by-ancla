import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { buildSessionUser } from "@/lib/auth";
import { localDateTimeToInstant } from "@/lib/time";

let seq = 0;
export async function makeEmployee(opts: {
  role?: "COLABORADOR" | "SUPERVISOR" | "RRHH" | "GERENCIA" | "SUPERADMIN";
  department?: string;
  supervisorId?: string | null;
  workMode?: "PRESENCIAL" | "REMOTO" | "EXTERNO";
  allowedModes?: ("PRESENCIAL" | "REMOTO" | "EXTERNO")[];
  consent?: boolean;
  lunchOverride?: number | null;
} = {}) {
  seq++;
  const tag = `${Date.now().toString(36)}${seq}`;
  const [role] = await db.select().from(s.roles).where(eq(s.roles.key, opts.role ?? "COLABORADOR"));
  const [dept] = await db.select().from(s.departments).where(eq(s.departments.name, opts.department ?? "Comercial"));
  const [user] = await db.insert(s.users).values({ username: `u${tag}`, email: `u${tag}@test.local`, passwordHash: "x", roleId: role.id }).returning();
  const [emp] = await db
    .insert(s.employees)
    .values({
      userId: user.id,
      employeeCode: `T-${tag}`,
      fullName: `Prueba ${tag}`,
      departmentId: dept.id,
      supervisorId: opts.supervisorId ?? null,
      hireDate: "2025-01-01",
      workMode: opts.workMode ?? "PRESENCIAL",
      allowedModes: opts.allowedModes ?? [opts.workMode ?? "PRESENCIAL"],
      locationConsentAt: opts.consent ? new Date() : null,
      lunchMinutesOverride: opts.lunchOverride ?? null,
    })
    .returning();
  return { user, emp, session: () => buildSessionUser(user, role, "test-session") };
}

/** Instante para una hora local de Tegucigalpa. */
export const at = (date: string, hhmm: string) => localDateTimeToInstant(date, hhmm);

export async function dayOf(employeeId: string, date: string) {
  const [d] = await db.select().from(s.attendanceDays).where(and(eq(s.attendanceDays.employeeId, employeeId), eq(s.attendanceDays.workDate, date)));
  return d;
}
export async function incidentsOf(employeeId: string) {
  return db.select().from(s.incidents).where(eq(s.incidents.employeeId, employeeId));
}
export async function setSettings(v: Partial<typeof s.companySettings.$inferInsert>) {
  await db.update(s.companySettings).set(v).where(eq(s.companySettings.id, 1));
}
