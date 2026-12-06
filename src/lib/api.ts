import { NextResponse } from "next/server";
import { ZodError, type ZodTypeAny, type z } from "zod";
import { AppError, badRequest } from "./errors";

type Handler<C> = (req: Request, ctx: C) => Promise<Response | unknown>;

/** Envuelve un route handler: respuestas JSON consistentes y manejo de errores sin filtrar detalles internos. */
export function api<C = { params: Promise<Record<string, string>> }>(fn: Handler<C>) {
  return async (req: Request, ctx: C) => {
    try {
      const out = await fn(req, ctx);
      if (out instanceof Response) return out;
      return NextResponse.json(out ?? { ok: true });
    } catch (e) {
      if (e instanceof AppError) {
        return NextResponse.json({ error: e.message, code: e.code, details: e.details }, { status: e.status });
      }
      if (e instanceof ZodError) {
        const first = e.issues[0];
        return NextResponse.json(
          { error: first?.message ?? "Datos inválidos", code: "VALIDATION", details: e.issues.map((i) => ({ path: i.path.join("."), message: i.message })) },
          { status: 400 },
        );
      }
      const pgCode = (e as { code?: string })?.code ?? (e as { cause?: { code?: string } })?.cause?.code;
      if (pgCode === "23505") {
        return NextResponse.json({ error: "Ya existe un registro con esos datos", code: "DUPLICATE" }, { status: 409 });
      }
      console.error("[api] Error no controlado", req.method, new URL(req.url).pathname, e);
      return NextResponse.json({ error: "Error interno del servidor. Inténtalo de nuevo.", code: "INTERNAL" }, { status: 500 });
    }
  };
}

export async function parseBody<S extends ZodTypeAny>(req: Request, schema: S): Promise<z.infer<S>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw badRequest("Cuerpo de la solicitud inválido");
  }
  return schema.parse(raw);
}

export function parseQuery<S extends ZodTypeAny>(req: Request, schema: S): z.infer<S> {
  const params = Object.fromEntries(new URL(req.url).searchParams.entries());
  return schema.parse(params);
}
