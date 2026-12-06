"use client";
import clsx from "clsx";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Home, Fingerprint, Clock, CalendarDays, Inbox, History, User, BarChart3, Activity, Users, Building2, CalendarClock,
  CheckSquare, AlertTriangle, FileText, ShieldCheck, Bell, Settings, LogOut, Menu, X, WifiOff, KeyRound,
} from "lucide-react";
import type { NavSection } from "@/lib/nav";
import { Brand } from "./brand";
import { Avatar } from "./ui";
import { apiFetch } from "./client";

const ICONS = {
  home: Home, fingerprint: Fingerprint, clock: Clock, calendar: CalendarDays, inbox: Inbox, history: History, user: User,
  chart: BarChart3, activity: Activity, users: Users, building: Building2, calendarClock: CalendarClock, check: CheckSquare,
  alert: AlertTriangle, file: FileText, shield: ShieldCheck, bell: Bell, settings: Settings,
} as const;

type ShellUser = { name: string; role: string; photoFileId: string | null; username: string };

function isActive(path: string, href: string) {
  if (href === "/" || href === "/admin") return path === href;
  return path === href || path.startsWith(href + "/");
}

function NavList({ sections, path, onNavigate }: { sections: NavSection[]; path: string; onNavigate?: () => void }) {
  return (
    <nav className="space-y-7">
      {sections.map((s) => (
        <div key={s.title}>
          <div className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/35">{s.title}</div>
          <ul className="space-y-0.5">
            {s.items.map((i) => {
              const Icon = ICONS[i.icon as keyof typeof ICONS] ?? Home;
              const active = isActive(path, i.href);
              return (
                <li key={i.href}>
                  <a
                    href={i.href}
                    onClick={onNavigate}
                    className={clsx(
                      "group flex items-center gap-3 rounded-xl px-3 py-2 text-[13.5px] font-medium transition",
                      active ? "bg-white/[0.09] text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]" : "text-white/60 hover:bg-white/[0.05] hover:text-white",
                    )}
                  >
                    <Icon className={clsx("h-[18px] w-[18px] transition", active ? "text-brand-200" : "text-white/40 group-hover:text-white/70")} />
                    {i.label}
                    {active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-brand-300" />}
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function Shell({ sections, user, logoUrl, unread, children }: { sections: NavSection[]; user: ShellUser; logoUrl: string | null; unread: number; children: React.ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const up = () => setOnline(navigator.onLine);
    up();
    window.addEventListener("online", up);
    window.addEventListener("offline", up);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", up);
    };
  }, []);
  useEffect(() => setOpen(false), [path]);

  async function logout() {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } finally {
      window.location.href = "/login";
    }
  }

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="px-5 pb-6 pt-6">
        <Brand logoUrl={logoUrl} light compact />
      </div>
      <div className="flex-1 overflow-y-auto px-3 pb-6">
        <NavList sections={sections} path={path} onNavigate={() => setOpen(false)} />
      </div>
      <div className="border-t border-white/[0.06] p-3">
        <div className="flex items-center gap-3 rounded-xl p-2">
          <Avatar name={user.name} fileId={user.photoFileId} size={34} className="ring-navy" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-semibold text-white">{user.name}</div>
            <div className="truncate text-[11px] text-white/45">{user.role}</div>
          </div>
          <button onClick={logout} className="rounded-lg p-2 text-white/45 hover:bg-white/5 hover:text-white" title="Cerrar sesión" aria-label="Cerrar sesión">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  const bottom = sections[0]?.items.filter((i) => ["/", "/marcar", "/historial", "/solicitudes"].includes(i.href)) ?? [];

  return (
    <div className="min-h-dvh">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[264px] bg-navy lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-navy/50 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[284px] animate-fade-up bg-navy shadow-2xl">
            <button onClick={() => setOpen(false)} className="absolute right-3 top-5 rounded-lg p-2 text-white/60" aria-label="Cerrar menú">
              <X className="h-5 w-5" />
            </button>
            {sidebar}
          </aside>
        </div>
      )}
      <div className="min-w-0 lg:pl-[264px]">
        <header className="sticky top-0 z-30 border-b border-slate-200/60 bg-canvas/80 backdrop-blur-xl">
          <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-10">
            <button onClick={() => setOpen(true)} className="-ml-1 rounded-lg p-2 text-ink-soft hover:bg-white lg:hidden" aria-label="Abrir menú">
              <Menu className="h-5 w-5" />
            </button>
            <div className="lg:hidden">
              <Brand logoUrl={logoUrl} compact />
            </div>
            <div className="ml-auto flex items-center gap-1.5">
              {!online && (
                <span className="mr-2 inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-900">
                  <WifiOff className="h-3.5 w-3.5" /> Sin conexión
                </span>
              )}
              <a href="/notificaciones" className="relative rounded-xl p-2.5 text-ink-soft transition hover:bg-white hover:text-ink" aria-label="Notificaciones">
                <Bell className="h-5 w-5" />
                {unread > 0 && <span className="absolute right-1.5 top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">{unread > 99 ? "99+" : unread}</span>}
              </a>
              <div className="relative">
                <button onClick={() => setMenu((m) => !m)} className="flex items-center gap-2 rounded-xl p-1 pr-2 hover:bg-white" aria-haspopup="menu">
                  <Avatar name={user.name} fileId={user.photoFileId} size={32} />
                  <span className="hidden text-sm font-medium text-ink sm:block">{user.name.split(" ")[0]}</span>
                </button>
                {menu && (
                  <>
                    <div className="fixed inset-0 z-10" onClick={() => setMenu(false)} />
                    <div className="absolute right-0 z-20 mt-2 w-56 animate-fade-up rounded-2xl bg-white p-1.5 shadow-lift ring-1 ring-black/5" role="menu">
                      <div className="px-3 py-2">
                        <div className="truncate text-sm font-semibold">{user.name}</div>
                        <div className="truncate text-xs text-ink-soft">@{user.username} · {user.role}</div>
                      </div>
                      <a href="/perfil" className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm hover:bg-slate-50"><User className="h-4 w-4 text-ink-soft" /> Mi perfil</a>
                      <a href="/perfil#seguridad" className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm hover:bg-slate-50"><KeyRound className="h-4 w-4 text-ink-soft" /> Cambiar contraseña</a>
                      <button onClick={logout} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-rose-600 hover:bg-rose-50"><LogOut className="h-4 w-4" /> Cerrar sesión</button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-[1400px] px-4 pb-28 pt-6 sm:px-6 sm:pt-8 lg:px-10 lg:pb-12">{children}</main>
      </div>
      {bottom.length > 0 && (
        <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden">
          <ul className="grid grid-cols-4">
            {bottom.map((i) => {
              const Icon = ICONS[i.icon as keyof typeof ICONS];
              const active = isActive(path, i.href);
              return (
                <li key={i.href}>
                  <a href={i.href} className={clsx("flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium", active ? "text-brand" : "text-ink-faint")}>
                    <Icon className="h-5 w-5" />
                    {({ "/": "Inicio", "/marcar": "Marcar", "/historial": "Historial", "/solicitudes": "Solicitudes" } as Record<string, string>)[i.href]}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
    </div>
  );
}
