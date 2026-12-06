/**
 * DATOS DE DEMOSTRACIÓN — solo para desarrollo / staging.
 * Se niega a ejecutarse en producción salvo ALLOW_DEMO_SEED=true. Nunca usar en la base de datos real.
 */
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { db, pool } from "../src/db";
import * as s from "../src/db/schema";
import { punch } from "../src/lib/attendance/engine";
import { localDateTimeToInstant, localDateOf, addDaysStr, localWeekday } from "../src/lib/time";

if (process.env.NODE_ENV === "production" && process.env.ALLOW_DEMO_SEED !== "true") {
  console.error("[demo] Bloqueado: no se cargan datos de demostración en producción.");
  process.exit(1);
}

const PEOPLE: [string, string, string, "SUPERVISOR" | "RRHH" | "GERENCIA" | "COLABORADOR", ("PRESENCIAL" | "REMOTO" | "EXTERNO")[]][] = [
  ["María Fernanda López", "Gerencia General", "Gerente General", "GERENCIA", ["PRESENCIAL", "REMOTO"]],
  ["Carlos Andrés Mejía", "Recursos Humanos", "Gerente de Recursos Humanos", "RRHH", ["PRESENCIAL"]],
  ["Daniela Zelaya", "Recursos Humanos", "Analista de Recursos Humanos", "COLABORADOR", ["PRESENCIAL"]],
  ["José Luis Banegas", "Producción Audiovisual", "Productor Audiovisual", "SUPERVISOR", ["PRESENCIAL", "EXTERNO"]],
  ["Andrea Castillo", "Producción Audiovisual", "Camarógrafo", "COLABORADOR", ["PRESENCIAL", "EXTERNO"]],
  ["Kevin Rodríguez", "Producción Audiovisual", "Editor de Video", "COLABORADOR", ["PRESENCIAL", "REMOTO"]],
  ["Gabriela Murillo", "Comercial", "Coordinador Comercial", "SUPERVISOR", ["PRESENCIAL", "EXTERNO"]],
  ["Luis Fernando Ávila", "Comercial", "Ejecutivo Comercial", "COLABORADOR", ["PRESENCIAL", "EXTERNO"]],
  ["Sofía Paz", "Comercial", "Ejecutivo Comercial", "COLABORADOR", ["PRESENCIAL", "EXTERNO"]],
  ["Ricardo Funes", "Diseño Gráfico", "Director de Arte", "COLABORADOR", ["PRESENCIAL", "REMOTO"]],
  ["Valeria Ordóñez", "Diseño Gráfico", "Diseñador Gráfico", "COLABORADOR", ["REMOTO"]],
  ["Diego Hernández", "Marketing", "Especialista en Marketing", "COLABORADOR", ["PRESENCIAL", "REMOTO"]],
  ["Paola Rivera", "Marketing", "Community Manager", "COLABORADOR", ["REMOTO", "PRESENCIAL"]],
  ["Héctor Amaya", "Administración", "Contador", "COLABORADOR", ["PRESENCIAL"]],
  ["Natalia Bonilla", "Administración", "Asistente Administrativo", "COLABORADOR", ["PRESENCIAL"]],
];

function rnd(seed: number) {
  let x = seed;
  return () => ((x = (x * 9301 + 49297) % 233280) / 233280);
}
const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

async function main() {
  const existing = await db.select().from(s.employees).where(eq(s.employees.employeeCode, "DEMO-001"));
  if (existing.length) {
    console.log("[demo] Ya existen datos de demostración.");
    return;
  }
  const pw = await bcrypt.hash("Demo12345ontime", 12);
  const roles = Object.fromEntries((await db.select().from(s.roles)).map((r) => [r.key, r.id]));
  const depts = Object.fromEntries((await db.select().from(s.departments)).map((d) => [d.name, d.id]));
  const pos = await db.select().from(s.positions);
  const created: { id: string; userId: string; name: string; modes: string[]; dept: string; role: string }[] = [];
  let i = 0;
  for (const [name, dept, position, role, modes] of PEOPLE) {
    i++;
    const username = name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(" ").filter((_, k, a) => k === 0 || k === a.length - 1).join(".");
    const [u] = await db.insert(s.users).values({ username, email: `${username}@ancla.demo`, passwordHash: pw, roleId: roles[role] }).returning();
    const [e] = await db
      .insert(s.employees)
      .values({
        userId: u.id,
        employeeCode: `DEMO-${String(i).padStart(3, "0")}`,
        fullName: name,
        departmentId: depts[dept],
        positionId: pos.find((p) => p.name === position && p.departmentId === depts[dept])?.id,
        hireDate: "2024-02-01",
        workMode: modes[0],
        allowedModes: modes,
        locationConsentAt: new Date(),
        createdAt: new Date("2026-11-01T12:00:00Z"),
      })
      .returning();
    created.push({ id: e.id, userId: u.id, name, modes, dept, role });
  }
  const byName = (n: string) => created.find((c) => c.name === n)!;
  const ger = byName("María Fernanda López");
  const prod = byName("José Luis Banegas");
  const com = byName("Gabriela Murillo");
  for (const c of created) {
    let sup: string | null = null;
    if (c.dept === "Producción Audiovisual" && c !== prod) sup = prod.id;
    else if (c.dept === "Comercial" && c !== com) sup = com.id;
    else if (c !== ger) sup = ger.id;
    await db.update(s.employees).set({ supervisorId: sup }).where(eq(s.employees.id, c.id));
  }

  const today = localDateOf(new Date());
  const r = rnd(42);
  let days = 0;
  for (let back = 15; back >= 1; back--) {
    const date = addDaysStr(today, -back);
    const wd = localWeekday(date);
    if (wd === 0 || wd === 6) continue;
    for (const c of created) {
      if (r() < 0.06) continue; // ausencia ocasional
      const mode = c.modes[Math.floor(r() * c.modes.length)] as "PRESENCIAL" | "REMOTO" | "EXTERNO";
      const inM = 8 * 60 - 12 + Math.floor(r() * (r() < 0.15 ? 55 : 22));
      const lunchStart = 11 * 60 + 30 + Math.floor(r() * 110);
      const lunchLen = 35 + Math.floor(r() * (r() < 0.2 ? 45 : 28));
      const outM = 17 * 60 - 10 + Math.floor(r() * 70);
      const P = (type: s.EventType, m: number, extra: Record<string, unknown> = {}) =>
        punch({ employeeId: c.id, actorUserId: c.userId, type, now: localDateTimeToInstant(date, hm(m)), ...extra });
      await P("CLOCK_IN", inM, {
        workMode: mode,
        location: mode === "PRESENCIAL" ? { latitude: 14.0818, longitude: -87.2068, accuracy: 15 } : null,
        external: mode === "EXTERNO" ? { activityType: c.dept === "Comercial" ? "Visitas comerciales" : "Producción audiovisual", client: ["Banco Atlántida", "Tigo", "Grupo Jaremar", "Cervecería Hondureña"][Math.floor(r() * 4)], project: "Campaña Q4", description: "Actividad en locación del cliente" } : null,
      });
      if (r() < 0.25) {
        const bs = 9 * 60 + 30 + Math.floor(r() * 60);
        await P("BREAK_START", bs, { breakInfo: { breakType: r() < 0.5 ? "TRAMITE" : "REUNION", reason: r() < 0.5 ? "Trámite bancario" : "Reunión con proveedor" } });
        await P("BREAK_END", bs + 15 + Math.floor(r() * 30));
      }
      await P("LUNCH_START", lunchStart);
      await P("LUNCH_END", lunchStart + lunchLen);
      if (r() < 0.04 && back <= 3) continue; // olvidó marcar salida → la detectará el cron
      await P("CLOCK_OUT", outM);
      days++;
    }
  }
  console.log(`[demo] ${created.length} colaboradores y ${days} jornadas de ejemplo creadas. Contraseña de todos: Demo12345ontime`);
}

main()
  .then(() => pool.end())
  .catch(async (e) => {
    console.error(e);
    await pool.end();
    process.exit(1);
  });
