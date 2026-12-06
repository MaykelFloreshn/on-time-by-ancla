/** Servicio cron de Railway: ejecuta las automatizaciones y termina. Programar cada 5 minutos. */
import { runAutomations } from "../src/lib/automation";
import { pool } from "../src/db";

runAutomations(new Date())
  .then(async (stats) => {
    console.log("[cron] OK", new Date().toISOString(), JSON.stringify(stats));
    await pool.end();
    process.exit(0);
  })
  .catch(async (e) => {
    console.error("[cron] Error", e);
    await pool.end();
    process.exit(1);
  });
