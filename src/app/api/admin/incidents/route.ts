import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { incidents } from "@/db/schema";
import { api, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { logChange } from "@/lib/crud";
import { assertEmployeeAccess } from "@/lib/scope";
import { conflict, forbidden, notFound } from "@/lib/errors";
import { zText, zUuid } from "@/lib/validation";

const Body = z.object({ id: zUuid, status: z.enum(["JUSTIFIED", "RESOLVED", "DISMISSED", "OPEN"]), resolution: zText(500, 3) });

/** Resolver / justificar / descartar / reabrir una incidencia. Nunca se elimina. */
export const POST = api(async (req) => {
  const u = await requirePermission("incidents.manage");
  const b = await parseBody(req, Body);
  const [inc] = await db.select().from(incidents).where(eq(incidents.id, b.id));
  if (!inc) throw notFound();
  if (inc.employeeId === u.employee?.id) throw forbidden("No puedes resolver tus propias incidencias");
  await assertEmployeeAccess(u, inc.employeeId);
  if (inc.status === b.status) throw conflict("La incidencia ya tiene ese estado");
  await db
    .update(incidents)
    .set({ status: b.status, resolution: b.resolution, resolvedById: b.status === "OPEN" ? null : u.userId, resolvedAt: b.status === "OPEN" ? null : new Date() })
    .where(eq(incidents.id, b.id));
  await logChange(u, "INCIDENT_" + b.status, "incident", b.id, { status: inc.status, resolution: inc.resolution }, { status: b.status, resolution: b.resolution });
  return { ok: true };
});
