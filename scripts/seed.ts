/**
 * Datos iniciales de PRODUCCIÓN (idempotente; se ejecuta en cada despliegue).
 * No crea colaboradores ficticios. Solo catálogos, configuración y el Superadministrador inicial.
 *
 * Credenciales iniciales:
 *   - Usa SEED_ADMIN_USERNAME / SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD si están definidas.
 *   - Si no hay contraseña definida, genera una aleatoria y la imprime UNA sola vez en los logs.
 *   - En ambos casos el administrador debe cambiarla en su primer inicio de sesión.
 */
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { eq, sql } from "drizzle-orm";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import * as s from "../src/db/schema";
import { PERMISSIONS, ROLE_DEFINITIONS, type RoleKey } from "../src/lib/permissions";

const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : undefined });
const db = drizzle(pool, { schema: s });

const DEPARTMENTS = ["Gerencia General", "Comercial", "Administración", "Diseño Gráfico", "Producción Audiovisual", "Marketing", "Recursos Humanos"];

const POSITIONS: Record<string, string[]> = {
  "Gerencia General": ["Gerente General"],
  Comercial: ["Ejecutivo Comercial", "Coordinador Comercial"],
  Administración: ["Asistente Administrativo", "Contador"],
  "Diseño Gráfico": ["Diseñador Gráfico", "Director de Arte"],
  "Producción Audiovisual": ["Productor Audiovisual", "Camarógrafo", "Editor de Video"],
  Marketing: ["Especialista en Marketing", "Community Manager"],
  "Recursos Humanos": ["Gerente de Recursos Humanos", "Analista de Recursos Humanos"],
};

const LEAVE_TYPES: (typeof s.leaveTypes.$inferInsert)[] = [
  { code: "PERMISO_PERSONAL", name: "Permiso personal", approvalLevels: ["SUPERVISOR", "HR"], requiresTime: true },
  { code: "CITA_MEDICA", name: "Cita médica", approvalLevels: ["SUPERVISOR", "HR"], requiresTime: true },
  { code: "VACACIONES", name: "Vacaciones", approvalLevels: ["SUPERVISOR", "HR", "MANAGEMENT"] },
  { code: "AUSENCIA_JUSTIFICADA", name: "Ausencia justificada", approvalLevels: ["HR"] },
  { code: "REMOTO_EXTRA", name: "Trabajo remoto extraordinario", approvalLevels: ["SUPERVISOR"], justifiesAbsence: false, grantsWorkMode: "REMOTO" },
  { code: "TRABAJO_EXTERNO", name: "Trabajo externo", approvalLevels: ["SUPERVISOR"], justifiesAbsence: false, grantsWorkMode: "EXTERNO" },
  { code: "CAMBIO_HORARIO", name: "Cambio de horario", approvalLevels: ["SUPERVISOR", "HR"], justifiesAbsence: false, requiresTime: true },
  { code: "SALIDA_ANTICIPADA", name: "Salida anticipada", approvalLevels: ["SUPERVISOR"], justifiesAbsence: false, requiresTime: true },
  { code: "HORAS_EXTRAS", name: "Horas extras", approvalLevels: ["SUPERVISOR", "MANAGEMENT"], justifiesAbsence: false, requiresTime: true },
  { code: "DIA_COMPENSATORIO", name: "Días compensatorios", approvalLevels: ["SUPERVISOR", "HR"] },
];

const RULES: (typeof s.notificationRules.$inferInsert)[] = [
  { type: "ENTRY_PENDING", name: "Entrada pendiente", notifyEmployee: true, notifySupervisor: false, thresholdMinutes: 15 },
  { type: "LATE", name: "Tardanza", notifyEmployee: false, notifySupervisor: true },
  { type: "LUNCH_NEAR", name: "Almuerzo próximo a exceder", notifyEmployee: true, thresholdMinutes: 10 },
  { type: "LUNCH_EXCEEDED", name: "Almuerzo excedido", notifyEmployee: true, notifySupervisor: true },
  { type: "DAY_UNCLOSED", name: "Jornada sin cerrar", notifyEmployee: true, notifySupervisor: true, thresholdMinutes: 60 },
  { type: "REQUEST_PENDING", name: "Solicitud pendiente", notifyEmployee: false },
  { type: "REQUEST_APPROVED", name: "Solicitud aprobada", notifyEmployee: true },
  { type: "REQUEST_REJECTED", name: "Solicitud rechazada", notifyEmployee: true },
  { type: "INCIDENT_NEW", name: "Incidencia nueva", notifyEmployee: false, notifySupervisor: true, recipientRoles: ["RRHH"] },
  { type: "BREAK_PENDING", name: "Salida temporal por revisar", notifyEmployee: false, notifySupervisor: true },
  { type: "DAILY_SUMMARY", name: "Resumen diario para Gerencia", notifyEmployee: false, recipientRoles: ["GERENCIA", "SUPERADMIN"], sendTime: "18:00" },
];

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL no está configurada");

  await db.transaction(async (tx) => {
    // Permisos
    for (const [key, description] of Object.entries(PERMISSIONS)) {
      await tx.insert(s.permissions).values({ key, description }).onConflictDoUpdate({ target: s.permissions.key, set: { description } });
    }
    const perms = await tx.select().from(s.permissions);
    const permId = Object.fromEntries(perms.map((p) => [p.key, p.id]));

    // Roles: se crean con su matriz inicial. Si ya existen no se pisan sus permisos (se administran desde Configuración),
    // salvo SUPERADMIN, que siempre tiene todos.
    for (const [key, def] of Object.entries(ROLE_DEFINITIONS) as [RoleKey, (typeof ROLE_DEFINITIONS)[RoleKey]][]) {
      const [existing] = await tx.select().from(s.roles).where(eq(s.roles.key, key));
      const role = existing ?? (await tx.insert(s.roles).values({ key, name: def.name, description: def.description, rank: def.rank }).returning())[0];
      if (!existing || key === "SUPERADMIN") {
        const list = key === "SUPERADMIN" ? Object.keys(PERMISSIONS) : def.permissions;
        await tx
          .insert(s.rolePermissions)
          .values(list.map((p) => ({ roleId: role.id, permissionId: permId[p] })))
          .onConflictDoNothing();
      }
    }

    await tx.insert(s.companySettings).values({ id: 1 }).onConflictDoNothing();

    // Departamentos y cargos (solo si no existen; son editables)
    const deptCount = await tx.$count(s.departments);
    if (deptCount === 0) {
      for (const name of DEPARTMENTS) {
        const [d] = await tx.insert(s.departments).values({ name }).returning();
        for (const p of POSITIONS[name] ?? []) await tx.insert(s.positions).values({ name: p, departmentId: d.id });
      }
    }

    for (const lt of LEAVE_TYPES) await tx.insert(s.leaveTypes).values(lt).onConflictDoNothing();
    for (const r of RULES) await tx.insert(s.notificationRules).values(r).onConflictDoNothing();

    // Horario base editable: L–V 8:00–17:00, sábado configurable (inicialmente libre), almuerzo flexible 60 min.
    const scheduleCount = await tx.$count(s.schedules);
    if (scheduleCount === 0) {
      const [sch] = await tx
        .insert(s.schedules)
        .values({ name: "Horario general", description: "Lunes a viernes 8:00 a. m. a 5:00 p. m. Almuerzo flexible de 60 minutos.", toleranceMinutes: 10, lunchMinutes: 60 })
        .returning();
      for (let wd = 0; wd <= 6; wd++) {
        const work = wd >= 1 && wd <= 5;
        await tx.insert(s.scheduleDays).values({ scheduleId: sch.id, weekday: wd, isWorkday: work, startTime: work ? "08:00" : null, endTime: work ? "17:00" : null });
      }
      const depts = await tx.select().from(s.departments);
      for (const d of depts) await tx.insert(s.scheduleAssignments).values({ scheduleId: sch.id, departmentId: d.id, startDate: "2026-01-01" });
    }
  });

  // Superadministrador inicial
  const [superRole] = await db.select().from(s.roles).where(eq(s.roles.key, "SUPERADMIN"));
  const admins = await db.select({ id: s.users.id }).from(s.users).where(eq(s.users.roleId, superRole.id));
  if (admins.length === 0) {
    const username = process.env.SEED_ADMIN_USERNAME || "superadmin";
    const email = process.env.SEED_ADMIN_EMAIL || "superadmin@ancla.local";
    const provided = process.env.SEED_ADMIN_PASSWORD;
    const password = provided || crypto.randomBytes(12).toString("base64url") + "7a";
    const hash = await bcrypt.hash(password, 12);
    await db.transaction(async (tx) => {
      const [u] = await tx.insert(s.users).values({ username, email, passwordHash: hash, roleId: superRole.id, mustChangePassword: true }).returning();
      const [dept] = await tx.select().from(s.departments).where(sql`lower(${s.departments.name}) = 'gerencia general'`);
      await tx.insert(s.employees).values({
        userId: u.id,
        employeeCode: "ADM-0001",
        fullName: process.env.SEED_ADMIN_NAME || "Superadministrador",
        departmentId: dept?.id ?? null,
        hireDate: new Date().toISOString().slice(0, 10),
        workMode: "PRESENCIAL",
        allowedModes: ["PRESENCIAL", "REMOTO", "EXTERNO"],
      });
      await tx.insert(s.auditLogs).values({ action: "SEED_SUPERADMIN", entity: "user", entityId: u.id, after: { username } });
    });
    console.log("──────────────────────────────────────────────────────────");
    console.log(" ON TIME by Ancla — Superadministrador inicial creado");
    console.log(`   Usuario:    ${username}`);
    if (!provided) console.log(`   Contraseña: ${password}   (temporal, se pedirá cambiarla)`);
    else console.log("   Contraseña: la definida en SEED_ADMIN_PASSWORD (se pedirá cambiarla)");
    console.log("──────────────────────────────────────────────────────────");
  }
  console.log("[seed] Datos iniciales verificados");
  await pool.end();
}

main().catch(async (e) => {
  console.error("[seed] Error:", e);
  await pool.end();
  process.exit(1);
});
