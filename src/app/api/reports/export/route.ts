import { z } from "zod";
import { api, parseQuery } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getScope, type Scope } from "@/lib/scope";
import { buildReport, REPORTS, type ReportKey } from "@/lib/reports";
import { toCSV, toPDF, toXLSX } from "@/lib/export";
import { getSettings } from "@/lib/settings";
import { badRequest, forbidden } from "@/lib/errors";
import { fmtDateTime } from "@/lib/time";
import { audit } from "@/lib/audit";
import { getRequestMeta } from "@/lib/request-meta";
import { zDate, zUuid, zWorkMode } from "@/lib/validation";
import { rateLimit } from "@/lib/rate-limit";

const Q = z.object({
  report: z.enum(Object.keys(REPORTS) as [ReportKey, ...ReportKey[]]),
  format: z.enum(["csv", "xlsx", "pdf"]),
  from: zDate,
  to: zDate,
  departmentId: zUuid.optional().or(z.literal("").transform(() => undefined)),
  employeeId: zUuid.optional().or(z.literal("").transform(() => undefined)),
  mode: zWorkMode.optional().or(z.literal("").transform(() => undefined)),
});

export const GET = api(async (req) => {
  const u = await requireUser();
  rateLimit(`export:${u.userId}`, 30, 60_000);
  const q = parseQuery(req, Q);
  if (q.to < q.from) throw badRequest("Rango de fechas inválido");
  const days = (Date.parse(q.to) - Date.parse(q.from)) / 86400_000;
  if (days > 370) throw badRequest("El rango máximo es de un año");
  let scope: Scope;
  if (u.permissions.has("reports.view")) scope = await getScope(u);
  else if (u.employee && u.permissions.has("attendance.view_own") && ["individual", "almuerzos", "permisos", "incidencias"].includes(q.report)) {
    // El colaborador solo puede exportar su propia información
    scope = { all: false, employeeIds: [u.employee.id] };
  } else throw forbidden();

  const table = await buildReport(q.report, scope, q);
  const s = await getSettings();
  const meta = { company: s.companyName, generatedAt: fmtDateTime(new Date(), s.timezone), generatedBy: u.username };
  const base = `ontime-${q.report}-${q.from}_${q.to}`;
  let body: Buffer;
  let type: string;
  if (q.format === "csv") [body, type] = [toCSV(table), "text/csv; charset=utf-8"];
  else if (q.format === "xlsx") [body, type] = [await toXLSX(table, meta), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"];
  else [body, type] = [await toPDF(table, meta), "application/pdf"];
  await audit({ actorUserId: u.userId, action: "REPORT_EXPORT", entity: "report", entityId: q.report, after: q, meta: await getRequestMeta() });
  return new Response(new Uint8Array(body), {
    headers: { "Content-Type": type, "Content-Disposition": `attachment; filename="${base}.${q.format}"`, "Cache-Control": "no-store" },
  });
});
