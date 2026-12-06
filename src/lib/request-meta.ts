import { headers } from "next/headers";

export type RequestMeta = { ip: string | null; userAgent: string | null };

export async function getRequestMeta(): Promise<RequestMeta> {
  const h = await headers();
  const fwd = h.get("x-forwarded-for");
  const ip = (fwd ? fwd.split(",")[0].trim() : h.get("x-real-ip")) || null;
  return { ip, userAgent: h.get("user-agent")?.slice(0, 300) ?? null };
}
