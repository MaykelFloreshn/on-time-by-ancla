import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_PATHS = ["/login", "/recuperar", "/restablecer", "/offline", "/manifest.webmanifest", "/sw.js", "/icons", "/brand", "/favicon.ico"];
const PUBLIC_API = ["/api/auth/login", "/api/auth/forgot", "/api/auth/reset", "/api/health", "/api/cron/tick", "/api/settings/public", "/api/files/public"];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const method = req.method.toUpperCase();

  // Protección CSRF: toda petición que modifica datos debe venir del mismo origen.
  if (pathname.startsWith("/api/") && !["GET", "HEAD", "OPTIONS"].includes(method) && pathname !== "/api/cron/tick") {
    const origin = req.headers.get("origin");
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    if (!origin || !host || new URL(origin).host !== host) {
      return NextResponse.json({ error: "Origen no permitido", code: "CSRF" }, { status: 403 });
    }
  }

  const hasSession = Boolean(req.cookies.get("ot_session")?.value);
  if (pathname.startsWith("/api/")) {
    if (!hasSession && !PUBLIC_API.some((p) => pathname.startsWith(p))) {
      return NextResponse.json({ error: "Debes iniciar sesión", code: "UNAUTHORIZED" }, { status: 401 });
    }
    return NextResponse.next();
  }
  if (!hasSession && !PUBLIC_PATHS.some((p) => pathname.startsWith(p))) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = pathname !== "/" ? `?next=${encodeURIComponent(pathname)}` : "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|fonts/).*)"],
};
