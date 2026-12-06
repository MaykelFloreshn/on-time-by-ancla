"use client";
import clsx from "clsx";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { CheckCircle2, AlertTriangle, X, Loader2, Info } from "lucide-react";
import { buttonClass } from "./ui";

// ───────── API ─────────
export class ApiError extends Error {
  constructor(message: string, public status: number, public code?: string, public offline = false) {
    super(message);
  }
}

export async function apiFetch<T = Record<string, unknown>>(url: string, opts: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    throw new ApiError("Sin conexión a internet. No se registró ningún cambio. Verifica tu conexión e inténtalo de nuevo.", 0, "OFFLINE", true);
  }
  let res: Response;
  try {
    res = await fetch(url, {
      method: opts.method ?? (opts.body || opts.form ? "POST" : "GET"),
      headers: opts.form ? undefined : { "Content-Type": "application/json" },
      body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
      credentials: "same-origin",
      cache: "no-store",
    });
  } catch {
    throw new ApiError("No se pudo conectar con el servidor. No se registró ningún cambio. Inténtalo de nuevo.", 0, "NETWORK", true);
  }
  let data: Record<string, unknown> = {};
  try {
    data = await res.json();
  } catch {
    /* sin cuerpo */
  }
  if (res.status === 401 && typeof window !== "undefined" && !url.includes("/api/auth/")) {
    window.location.href = "/login?expired=1";
  }
  if (!res.ok) throw new ApiError((data.error as string) ?? "Ocurrió un error", res.status, data.code as string);
  return data as T;
}

// ───────── Toasts ─────────
type Toast = { id: number; tone: "success" | "error" | "info"; title: string; text?: string };
const ToastCtx = createContext<(t: Omit<Toast, "id">) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((t: Omit<Toast, "id">) => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { ...t, id }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), t.tone === "error" ? 7000 : 4500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[100] flex flex-col items-center gap-2 px-4 lg:bottom-6 lg:items-end lg:pr-6" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className="pointer-events-auto flex w-full max-w-sm animate-fade-up items-start gap-3 rounded-2xl bg-white p-4 shadow-lift ring-1 ring-black/5">
            {t.tone === "success" ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" /> : t.tone === "error" ? <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" /> : <Info className="mt-0.5 h-5 w-5 shrink-0 text-brand" />}
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-ink">{t.title}</div>
              {t.text && <div className="mt-0.5 text-[13px] text-ink-soft">{t.text}</div>}
            </div>
            <button onClick={() => setItems((x) => x.filter((i) => i.id !== t.id))} className="text-ink-faint hover:text-ink" aria-label="Cerrar">
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

// ───────── Button ─────────
export function Button({
  children,
  variant = "primary",
  size = "md",
  loading,
  className,
  icon: Icon,
  ...rest
}: { variant?: "primary" | "secondary" | "ghost" | "danger" | "success"; size?: "sm" | "md" | "lg"; loading?: boolean; icon?: React.ComponentType<{ className?: string }> } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...rest} disabled={rest.disabled || loading} className={clsx(buttonClass(variant, size), className)}>
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : Icon ? <Icon className="h-4 w-4" /> : null}
      {children}
    </button>
  );
}

// ───────── Modal ─────────
export function Modal({ open, onClose, title, subtitle, children, footer, size = "md" }: { open: boolean; onClose: () => void; title: ReactNode; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode; size?: "sm" | "md" | "lg" | "xl" }) {
  const ref = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  // onClose cambia en cada render del padre (p. ej. el reloj de marcación se actualiza cada segundo).
  // Se guarda en una ref para que el efecto NO se repita: si se repitiera, devolvería el foco al primer
  // campo cada segundo, cerrando las listas desplegables abiertas e interrumpiendo lo que se escribe.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (!open || !mounted) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCloseRef.current();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    // Foco inicial una sola vez al abrir, en el primer campo (no en el botón de cerrar).
    const first = ref.current?.querySelector<HTMLElement>("input:not([type=hidden]),select,textarea") ?? ref.current?.querySelector<HTMLElement>("button");
    first?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, mounted]);
  if (!open || !mounted) return null;
  // Se renderiza en <body> (portal) para que ninguna animación o transform del contenido
  // cambie su posición ni lo deje debajo de la barra superior.
  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-navy/40 backdrop-blur-[2px] sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        className={clsx(
          "flex max-h-[92vh] w-full animate-fade-up flex-col rounded-t-3xl bg-white shadow-lift sm:rounded-3xl",
          size === "sm" && "sm:max-w-md",
          size === "md" && "sm:max-w-lg",
          size === "lg" && "sm:max-w-2xl",
          size === "xl" && "sm:max-w-4xl",
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-5">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-ink">{title}</h2>
            {subtitle && <p className="mt-0.5 text-sm text-ink-soft">{subtitle}</p>}
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-ink-faint hover:bg-slate-100 hover:text-ink" aria-label="Cerrar">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto px-6 py-5">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 px-6 py-4">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/** Hook para ejecutar una acción contra la API con estado de carga y toasts. */
export function useAction() {
  const toast = useToast();
  const [loading, setLoading] = useState(false);
  const run = useCallback(
    async <T,>(fn: () => Promise<T>, success?: string | ((r: T) => string | undefined)): Promise<T | undefined> => {
      setLoading(true);
      try {
        const r = await fn();
        const msg = typeof success === "function" ? success(r) : success;
        if (msg) toast({ tone: "success", title: msg });
        return r;
      } catch (e) {
        toast({ tone: "error", title: e instanceof ApiError && e.offline ? "Sin conexión" : "No se pudo completar", text: (e as Error).message });
        return undefined;
      } finally {
        setLoading(false);
      }
    },
    [toast],
  );
  return { run, loading };
}

/** Refresca los datos del servidor periódicamente (dashboards en vivo). */
export function AutoRefresh({ seconds = 30 }: { seconds?: number }) {
  const router = useRouter();
  const [stamp, setStamp] = useState<Date | null>(null);
  useEffect(() => {
    setStamp(new Date());
    const id = setInterval(() => {
      if (document.visibilityState === "visible" && navigator.onLine) {
        router.refresh();
        setStamp(new Date());
      }
    }, seconds * 1000);
    return () => clearInterval(id);
  }, [seconds, router]);
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-ink-faint">
      <span className="relative flex h-2 w-2">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
      </span>
      En vivo{stamp ? ` · ${stamp.toLocaleTimeString("es-HN", { hour: "numeric", minute: "2-digit", timeZone: "America/Tegucigalpa" })}` : ""}
    </span>
  );
}
