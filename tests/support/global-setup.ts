import { execSync } from "node:child_process";
import { Pool } from "pg";

/** Recrea la base de datos de pruebas: esquema limpio + migraciones + seed de producción. */
export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgresql://ontime:ontime_dev@localhost:5432/ontime_test";
  if (!/test/.test(url)) throw new Error("Por seguridad, la BD de pruebas debe contener 'test' en su nombre");
  const pool = new Pool({ connectionString: url });
  await pool.query("DROP SCHEMA IF EXISTS public CASCADE; DROP SCHEMA IF EXISTS drizzle CASCADE; CREATE SCHEMA public;");
  await pool.end();
  const env = { ...process.env, DATABASE_URL: url, SEED_ADMIN_PASSWORD: "TestAdmin12345" };
  execSync("npx tsx scripts/migrate.ts", { env, stdio: "pipe" });
  execSync("npx tsx scripts/seed.ts", { env, stdio: "pipe" });
}
