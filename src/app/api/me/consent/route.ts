import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { employees } from "@/db/schema";
import { api, parseBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { forbidden } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { getRequestMeta } from "@/lib/request-meta";

const Body = z.object({ consent: z.boolean() });

/** Consentimiento para guardar coordenadas en las marcaciones. Revocable en cualquier momento. */
export const POST = api(async (req) => {
  const u = await requireUser();
  if (!u.employee) throw forbidden();
  const { consent } = await parseBody(req, Body);
  await db.update(employees).set({ locationConsentAt: consent ? new Date() : null }).where(eq(employees.id, u.employee.id));
  await audit({ actorUserId: u.userId, action: consent ? "LOCATION_CONSENT_GRANTED" : "LOCATION_CONSENT_REVOKED", entity: "employee", entityId: u.employee.id, meta: await getRequestMeta() });
  return { ok: true };
});
