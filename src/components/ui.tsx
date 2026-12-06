import clsx from "clsx";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

export function Card({ className, children, ...rest }: { className?: string; children: ReactNode } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={clsx("card", className)} {...rest}>
      {children}
    </div>
  );
}

export function CardHeader({ title, subtitle, action, icon: Icon }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode; icon?: LucideIcon }) {
  return (
    <div className="flex items-start justify-between gap-4 px-5 pb-3 pt-5 sm:px-6">
      <div className="flex min-w-0 items-start gap-3">
        {Icon && (
          <div className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand">
            <Icon className="h-4 w-4" />
          </div>
        )}
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold tracking-tight text-ink">{title}</h3>
          {subtitle && <p className="mt-0.5 text-[13px] text-ink-soft">{subtitle}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

const tones = {
  slate: "bg-slate-100 text-slate-700 ring-slate-200",
  brand: "bg-brand-50 text-brand-700 ring-brand-100",
  green: "bg-emerald-50 text-emerald-700 ring-emerald-100",
  amber: "bg-amber-50 text-amber-800 ring-amber-100",
  red: "bg-rose-50 text-rose-700 ring-rose-100",
  sky: "bg-sky-50 text-sky-700 ring-sky-100",
  violet: "bg-violet-50 text-violet-700 ring-violet-100",
} as const;
export type Tone = keyof typeof tones;

export function Badge({ tone = "slate", children, dot, className }: { tone?: Tone; children: ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={clsx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset", tones[tone], className)}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />}
      {children}
    </span>
  );
}

export function PageHeader({ title, subtitle, actions, eyebrow }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1 text-xs font-semibold uppercase tracking-[0.14em] text-brand-400">{eyebrow}</div>}
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-[28px]">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-ink-soft">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, icon: Icon, tone = "brand", hint, href }: { label: string; value: ReactNode; icon: LucideIcon; tone?: Tone; hint?: ReactNode; href?: string }) {
  const iconTone: Record<Tone, string> = {
    slate: "bg-slate-100 text-slate-600",
    brand: "bg-brand-50 text-brand",
    green: "bg-emerald-50 text-emerald-600",
    amber: "bg-amber-50 text-amber-600",
    red: "bg-rose-50 text-rose-600",
    sky: "bg-sky-50 text-sky-600",
    violet: "bg-violet-50 text-violet-600",
  };
  const inner = (
    <div className="card flex h-full items-start justify-between gap-3 p-4 transition hover:shadow-lift sm:p-5">
      <div className="min-w-0">
        <div className="text-[12px] font-medium text-ink-soft">{label}</div>
        <div className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums text-ink sm:text-[28px]">{value}</div>
        {hint && <div className="mt-1 text-xs text-ink-faint">{hint}</div>}
      </div>
      <div className={clsx("grid h-9 w-9 shrink-0 place-items-center rounded-xl", iconTone[tone])}>
        <Icon className="h-[18px] w-[18px]" />
      </div>
    </div>
  );
  return href ? (
    <a href={href} className="block">
      {inner}
    </a>
  ) : (
    inner
  );
}

export function Avatar({ name, fileId, size = 36, className }: { name: string; fileId?: string | null; size?: number; className?: string }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
  const style = { width: size, height: size, fontSize: Math.max(10, size * 0.36) };
  if (fileId) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={`/api/files/${fileId}`} alt={name} style={style} className={clsx("shrink-0 rounded-full object-cover ring-2 ring-white", className)} />;
  }
  return (
    <div style={style} className={clsx("grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 font-semibold text-white ring-2 ring-white", className)}>
      {initials || "?"}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, text, action }: { icon: LucideIcon; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-slate-100 text-ink-faint">
        <Icon className="h-6 w-6" />
      </div>
      <div className="text-sm font-semibold text-ink">{title}</div>
      {text && <p className="mt-1 max-w-sm text-sm text-ink-soft">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Field({ label, hint, children, error }: { label: string; hint?: string; children: ReactNode; error?: string }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-ink-faint">{hint}</span>}
      {error && <span className="mt-1 block text-xs text-rose-600">{error}</span>}
    </label>
  );
}

export function LinkButton({ href, children, variant = "secondary", className, icon: Icon }: { href: string; children: ReactNode; variant?: "primary" | "secondary" | "ghost"; className?: string; icon?: LucideIcon }) {
  return (
    <a href={href} className={clsx(buttonClass(variant, "md"), className)}>
      {Icon && <Icon className="h-4 w-4" />}
      {children}
    </a>
  );
}

export function buttonClass(variant: "primary" | "secondary" | "ghost" | "danger" | "success" = "primary", size: "sm" | "md" | "lg" = "md") {
  return clsx(
    "inline-flex items-center justify-center gap-2 rounded-xl font-medium transition active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50",
    size === "sm" && "h-8 px-3 text-[13px]",
    size === "md" && "h-10 px-4 text-sm",
    size === "lg" && "h-12 px-5 text-[15px]",
    variant === "primary" && "bg-brand text-white shadow-sm hover:bg-brand-700",
    variant === "secondary" && "bg-white text-ink shadow-sm ring-1 ring-inset ring-slate-200 hover:bg-slate-50",
    variant === "ghost" && "text-ink-soft hover:bg-slate-100 hover:text-ink",
    variant === "danger" && "bg-rose-600 text-white shadow-sm hover:bg-rose-700",
    variant === "success" && "bg-emerald-600 text-white shadow-sm hover:bg-emerald-700",
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.12em] text-ink-soft">{children}</h2>;
}

export function KeyValue({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
      {items.map((i) => (
        <div key={i.label} className="min-w-0">
          <dt className="text-xs text-ink-soft">{i.label}</dt>
          <dd className="mt-0.5 truncate font-medium text-ink">{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}
