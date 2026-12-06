import { db, type DbOrTx } from "@/db";
import { auditLogs } from "@/db/schema";
import type { RequestMeta } from "./request-meta";

export type AuditInput = {
  actorUserId?: string | null;
  action: string;
  entity?: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  meta?: RequestMeta;
};

const SENSITIVE = /password|hash|token|secret/i;
function scrub(v: unknown): unknown {
  if (v === null || v === undefined) return v ?? null;
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) return v.map(scrub);
  if (Buffer.isBuffer(v)) return `[${v.length} bytes]`;
  if (typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) out[k] = SENSITIVE.test(k) ? "[oculto]" : scrub(val);
    return out;
  }
  return v;
}

export async function audit(input: AuditInput, tx: DbOrTx = db) {
  await tx.insert(auditLogs).values({
    actorUserId: input.actorUserId ?? null,
    action: input.action,
    entity: input.entity,
    entityId: input.entityId ?? null,
    before: input.before === undefined ? null : (scrub(input.before) as object),
    after: input.after === undefined ? null : (scrub(input.after) as object),
    ip: input.meta?.ip ?? null,
    userAgent: input.meta?.userAgent ?? null,
  });
}
