/**
 * Rate limiting en memoria (ventana deslizante simple).
 * Suficiente para una instancia de Railway. Si se escala a varias réplicas,
 * el bloqueo de cuentas por intentos fallidos sigue funcionando porque vive en PostgreSQL.
 */
import { tooMany } from "./errors";

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

export function rateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
  } else {
    b.count++;
    if (b.count > limit) throw tooMany();
  }
  if (buckets.size > 50_000) {
    for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
  }
}
