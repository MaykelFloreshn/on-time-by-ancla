/**
 * Prueba end-to-end HTTP contra un servidor en ejecución (next start).
 * Uso:  E2E_BASE=http://localhost:3200 E2E_ADMIN_USER=superadmin E2E_ADMIN_PASS=... npx tsx tests/e2e/run.ts
 * Requiere una base de datos recién sembrada (seed de producción) — NUNCA ejecutar contra producción.
 */
const BASE = process.env.E2E_BASE ?? "http://localhost:3200";
const ORIGIN = new URL(BASE).origin;
let passed = 0;
let failed = 0;
const results: string[] = [];

function check(name: string, cond: boolean, extra = "") {
  if (cond) {
    passed++;
    results.push(`  ✔ ${name}`);
  } else {
    failed++;
    results.push(`  ✘ ${name} ${extra}`);
  }
}

class Client {
  cookie = "";
  async req(method: string, path: string, body?: unknown, opts: { origin?: string | null; raw?: boolean } = {}) {
    const headers: Record<string, string> = {};
    if (this.cookie) headers.cookie = this.cookie;
    if (body !== undefined) headers["content-type"] = "application/json";
    if (opts.origin !== null && method !== "GET") headers.origin = opts.origin ?? ORIGIN;
    const res = await fetch(BASE + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, redirect: "manual" });
    const set = res.headers.getSetCookie?.() ?? [];
    for (const c of set) {
      const [kv] = c.split(";");
      if (kv.startsWith("ot_session=")) this.cookie = kv.endsWith("=") ? "" : kv;
    }
    if (opts.raw) return { status: res.status, res, data: null as unknown as Record<string, unknown> };
    let data: Record<string, unknown> = {};
    try {
      data = (await res.json()) as Record<string, unknown>;
    } catch {
      /* sin JSON */
    }
    return { status: res.status, res, data };
  }
  get = (p: string) => this.req("GET", p);
  post = (p: string, b?: unknown, o?: { origin?: string | null }) => this.req("POST", p, b ?? {}, o);
  patch = (p: string, b?: unknown) => this.req("PATCH", p, b ?? {});
  async login(username: string, password: string) {
    return this.post("/api/auth/login", { username, password, remember: false });
  }
}

async function main() {
  const adminUser = process.env.E2E_ADMIN_USER ?? "superadmin";
  const adminPass = process.env.E2E_ADMIN_PASS ?? "E2eAdmin12345";
  const newAdminPass = "E2eAdmin12345-nueva";

  // ── Infraestructura
  const anon = new Client();
  const h = await anon.get("/api/health");
  check("Health check responde y la BD está disponible", h.status === 200 && h.data.db === "ok");
  check("API protegida sin sesión → 401", (await anon.get("/api/attendance/today")).status === 401);
  const page = await anon.req("GET", "/", undefined, { raw: true });
  check("Página protegida sin sesión → redirige a /login", page.status === 307 && (page.res.headers.get("location") ?? "").includes("/login"));
  check("Cron sin secreto → rechazado", [401, 503].includes((await anon.post("/api/cron/tick", {}, { origin: null })).status));
  const sec = await anon.req("GET", "/login", undefined, { raw: true });
  check("Cabeceras de seguridad (CSP, X-Frame-Options, nosniff)", !!sec.res.headers.get("content-security-policy") && sec.res.headers.get("x-frame-options") === "DENY" && sec.res.headers.get("x-content-type-options") === "nosniff");

  // ── Autenticación
  const admin = new Client();
  check("Contraseña incorrecta → 401 genérico", (await admin.login(adminUser, "incorrecta-123")).status === 401);
  let r = await admin.login(adminUser, adminPass);
  check("Login de Superadmin", r.status === 200 && r.data.mustChangePassword === true, JSON.stringify(r.data));
  check("Con contraseña temporal no puede operar (403)", (await admin.get("/api/attendance/today")).status === 403);
  check("Política de contraseñas rechaza claves débiles", (await admin.post("/api/auth/change-password", { currentPassword: adminPass, newPassword: "corta" })).status === 400);
  r = await admin.post("/api/auth/change-password", { currentPassword: adminPass, newPassword: newAdminPass });
  check("Cambio de contraseña obligatorio", r.status === 200);
  check("Superadmin opera tras el cambio", (await admin.get("/api/attendance/today")).status === 200);
  check("CSRF: POST sin cabecera Origin → 403", (await admin.post("/api/notifications/read", { all: true }, { origin: null })).status === 403);
  check("CSRF: POST desde otro origen → 403", (await admin.post("/api/notifications/read", { all: true }, { origin: "https://evil.example" })).status === 403);

  // ── Alta de colaboradores (contraseña temporal generada por el sistema)
  const deps = await admin.get("/api/attendance/today"); // calienta
  void deps;
  const tag = Date.now().toString(36);
  async function create(username: string, roleKey: string, supervisorId?: string, workMode = "PRESENCIAL", allowed = ["PRESENCIAL"]) {
    const res = await admin.post("/api/admin/employees", {
      fullName: `E2E ${username}`,
      email: `${username}.${tag}@e2e.local`,
      username: `${username}.${tag}`,
      employeeCode: `E2E-${username}-${tag}`,
      hireDate: "2025-01-01",
      workdayType: "TIEMPO_COMPLETO",
      workMode,
      allowedModes: allowed,
      roleKey,
      supervisorId: supervisorId ?? null,
    });
    return res;
  }
  const hrRes = await create("rrhh", "RRHH");
  check("Superadmin crea usuario de RR. HH. con contraseña temporal", hrRes.status === 200 && typeof hrRes.data.temporaryPassword === "string", JSON.stringify(hrRes.data));
  const supRes = await create("super", "SUPERVISOR");
  const aRes = await create("colab.a", "COLABORADOR", supRes.data.id as string, "REMOTO", ["REMOTO"]);
  const bRes = await create("colab.b", "COLABORADOR");
  check("Alta de supervisor y colaboradores", supRes.status === 200 && aRes.status === 200 && bRes.status === 200);
  check("Usuario duplicado → error claro", (await create("colab.a", "COLABORADOR")).status === 400);

  async function session(res: { data: Record<string, unknown> }) {
    const c = new Client();
    await c.login(res.data.username as string, res.data.temporaryPassword as string);
    await c.post("/api/auth/change-password", { currentPassword: res.data.temporaryPassword, newPassword: "Colaborador12345" });
    return c;
  }
  const hr = await session(hrRes);
  const sup = await session(supRes);
  const A = await session(aRes);
  const B = await session(bRes);

  // ── Roles y permisos en backend
  check("RR. HH. NO puede crear usuarios de Gerencia (403)", (await hr.post("/api/admin/employees", { fullName: "Intento Gerente", email: `g.${tag}@e2e.local`, username: `g.${tag}`, employeeCode: `G-${tag}`, hireDate: "2025-01-01", workdayType: "TIEMPO_COMPLETO", workMode: "PRESENCIAL", allowedModes: ["PRESENCIAL"], roleKey: "GERENCIA" })).status === 403);
  check("RR. HH. NO accede a configuración general (403)", (await hr.patch("/api/admin/settings", { defaultLunchMinutes: 30 })).status === 403);
  check("Colaborador NO accede a APIs administrativas (403)", (await A.post("/api/admin/departments", { name: "Hack" })).status === 403);
  check("Colaborador NO exporta reportes generales (403)", (await A.get(`/api/reports/export?report=general&format=csv&from=2026-01-01&to=2026-12-31`)).status === 403);
  check("Colaborador NO puede corregir marcaciones (403)", (await A.post("/api/admin/attendance/correct", { action: "VOID", dayId: "00000000-0000-0000-0000-000000000000", targetEventId: "00000000-0000-0000-0000-000000000000", reason: "intento" })).status === 403);

  // ── Marcación (hora del servidor)
  r = await A.post("/api/attendance/punch", { type: "CLOCK_IN", workMode: "REMOTO", clientRequestId: `e2e-a-in-${tag}` });
  check("Colaborador remoto marca entrada", r.status === 200 && r.data.message === "¡Listo! Tu entrada fue registrada correctamente", JSON.stringify(r.data));
  const serverTime = new Date(r.data.occurredAt as string).getTime();
  check("La hora registrada es la del servidor (±2 min)", Math.abs(serverTime - Date.now()) < 120_000);
  const dup = await A.post("/api/attendance/punch", { type: "CLOCK_IN", workMode: "REMOTO" });
  check("10. Segunda entrada → 409", dup.status === 409);
  const retry = await A.post("/api/attendance/punch", { type: "CLOCK_IN", workMode: "REMOTO", clientRequestId: `e2e-a-in-${tag}` });
  check("Reintento con el mismo identificador es idempotente (no duplica)", retry.status === 200 && retry.data.duplicate === true);
  check("No se puede enviar la hora desde el navegador (campo rechazado)", (await A.post("/api/attendance/punch", { type: "LUNCH_START", occurredAt: "2020-01-01T00:00:00Z" })).status === 400);
  check("Modalidad no autorizada → 403", (await B.post("/api/attendance/punch", { type: "CLOCK_IN", workMode: "EXTERNO" })).status === 403);
  check("Regresar de almuerzo sin haberlo iniciado → 409", (await A.post("/api/attendance/punch", { type: "LUNCH_END" })).status === 409);
  check("Inicio de almuerzo", (await A.post("/api/attendance/punch", { type: "LUNCH_START" })).status === 200);
  check("Salida durante el almuerzo → 409", (await A.post("/api/attendance/punch", { type: "CLOCK_OUT" })).status === 409);
  check("Regreso de almuerzo", (await A.post("/api/attendance/punch", { type: "LUNCH_END" })).status === 200);
  const todayA = await A.get("/api/attendance/today");
  check("Estado de jornada y acciones dinámicas", todayA.status === 200 && todayA.data.state === "WORKING" && Array.isArray(todayA.data.actions) && !(todayA.data.actions as string[]).includes("LUNCH_START"));
  r = await B.post("/api/attendance/punch", { type: "CLOCK_IN" });
  check("Colaborador presencial marca entrada (sin geocercas configuradas)", r.status === 200);
  const todayB = await B.get("/api/attendance/today");
  const dayB = (todayB.data.day as { id: string }).id;
  const dayA = (todayA.data.day as { id: string }).id;

  // ── 14. Acceso a información ajena
  check("14. Colaborador A NO ve la jornada de B (403)", (await A.get(`/api/attendance/days/${dayB}`)).status === 403);
  check("14. Colaborador A sí ve su propia jornada", (await A.get(`/api/attendance/days/${dayA}`)).status === 200);
  check("14. Supervisor ve la jornada de su equipo", (await sup.get(`/api/attendance/days/${dayA}`)).status === 200);
  check("14. Supervisor NO ve la jornada de otro equipo (403)", (await sup.get(`/api/attendance/days/${dayB}`)).status === 403);
  check("14. Colaborador A NO solicita correcciones sobre la jornada de B", (await A.post("/api/attendance/correction-requests", { attendanceDayId: dayB, eventType: "CLOCK_IN", date: "2026-01-01", time: "08:00", reason: "intento ajeno" })).status === 404);

  // ── Solicitudes y aprobación
  const types = await fetchLeaveTypeId(A);
  r = await A.post("/api/requests", { leaveTypeId: types, startDate: "2026-12-20", endDate: "2026-12-20", startTime: "09:00", endTime: "11:00", reason: "Cita médica de control" });
  check("11. Colaborador solicita permiso", r.status === 200, JSON.stringify(r.data));
  const reqId = r.data.id as string;
  check("RR. HH. no puede saltarse al supervisor (403)", (await hr.post(`/api/requests/${reqId}/decide`, { decision: "APPROVED" })).status === 403);
  check("El propio colaborador no puede aprobar (403)", (await A.post(`/api/requests/${reqId}/decide`, { decision: "APPROVED" })).status === 403);
  check("13. Supervisor aprueba la solicitud", (await sup.post(`/api/requests/${reqId}/decide`, { decision: "APPROVED", comment: "OK" })).status === 200);
  check("RR. HH. completa la aprobación", (await hr.post(`/api/requests/${reqId}/decide`, { decision: "APPROVED" })).status === 200);

  // ── 12. Corrección administrativa
  const det = await hr.get(`/api/attendance/days/${dayB}`);
  const inEv = (det.data.events as { id: string; type: string }[]).find((e) => e.type === "CLOCK_IN")!;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Tegucigalpa" });
  check("Corrección sin motivo → 400", (await hr.post("/api/admin/attendance/correct", { action: "REPLACE", dayId: dayB, targetEventId: inEv.id, date: today, time: "00:00", reason: "" })).status === 400);
  r = await hr.post("/api/admin/attendance/correct", { action: "REPLACE", dayId: dayB, targetEventId: inEv.id, date: today, time: "00:00", reason: "Ajuste de prueba e2e" });
  check("12. RR. HH. corrige una marcación con motivo", r.status === 200, JSON.stringify(r.data));
  const det2 = await hr.get(`/api/attendance/days/${dayB}`);
  const evs = det2.data.events as { id: string; voidedAt: string | null; source: string }[];
  check("El registro original se conserva anulado (no se borra)", evs.some((e) => e.id === inEv.id && e.voidedAt) && evs.some((e) => e.source === "ADMIN_CORRECTION"));
  check("Colaborador no puede corregir su propia jornada como admin (403)", (await B.post("/api/admin/attendance/correct", { action: "VOID", dayId: dayB, targetEventId: inEv.id, reason: "intento propio" })).status === 403);

  // ── Reportes
  for (const [fmt, magic, type] of [["xlsx", "PK", "spreadsheetml"], ["pdf", "%PDF", "application/pdf"], ["csv", "﻿", "text/csv"]] as const) {
    const res = await hr.req("GET", `/api/reports/export?report=general&format=${fmt}&from=${today}&to=${today}`, undefined, { raw: true });
    const buf = Buffer.from(await res.res.arrayBuffer());
    const head = fmt === "csv" ? buf.toString("utf8").slice(0, 1) : buf.subarray(0, magic.length).toString();
    check(`Exportación ${fmt.toUpperCase()} válida`, res.status === 200 && (res.res.headers.get("content-type") ?? "").includes(type) && head === magic);
  }
  const csv = await (await hr.req("GET", `/api/reports/export?report=individual&format=csv&from=${today}&to=${today}`, undefined, { raw: true })).res.text();
  check("El reporte usa datos reales (contiene a los colaboradores e2e)", csv.includes(`E2E colab.a`) && csv.includes(`E2E colab.b`));
  const own = await A.req("GET", `/api/reports/export?report=individual&format=csv&from=${today}&to=${today}`, undefined, { raw: true });
  const ownCsv = await own.res.text();
  check("El colaborador exporta solo SU información", own.status === 200 && ownCsv.includes("E2E colab.a") && !ownCsv.includes("E2E colab.b"));

  // ── Auditoría y sesiones
  check("Salida de jornada", (await A.post("/api/attendance/punch", { type: "CLOCK_OUT" })).status === 200);
  await A.post("/api/auth/logout");
  check("Tras cerrar sesión, la sesión queda revocada (401)", (await A.get("/api/attendance/today")).status === 401);

  // Bloqueo por intentos fallidos
  const brute = new Client();
  let last = 0;
  for (let i = 0; i < 6; i++) last = (await brute.login(bRes.data.username as string, "mala-clave-" + i)).status;
  check("Bloqueo de cuenta tras intentos fallidos (423)", last === 423 || last === 429);
  const unlock = await hr.post(`/api/admin/employees/${bRes.data.id}/status`, { action: "unlock" });
  check("RR. HH. desbloquea la cuenta", unlock.status === 200);

  console.log("\nON TIME by Ancla — Pruebas E2E HTTP\n" + results.join("\n"));
  console.log(`\n${passed} aprobadas, ${failed} fallidas`);
  process.exit(failed ? 1 : 0);
}

async function fetchLeaveTypeId(c: Client): Promise<string> {
  const r = await c.get("/api/leave-types");
  const t = (r.data.items as { id: string; code: string }[]).find((x) => x.code === "CITA_MEDICA");
  if (!t) throw new Error("No se encontró el tipo CITA_MEDICA");
  return t.id;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
