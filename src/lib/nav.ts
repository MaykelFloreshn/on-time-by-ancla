import type { SessionUser } from "./auth";

export type NavItem = { href: string; label: string; icon: string };
export type NavSection = { title: string; items: NavItem[] };

export function buildNav(u: SessionUser): NavSection[] {
  const has = (p: Parameters<SessionUser["permissions"]["has"]>[0]) => u.permissions.has(p);
  const sections: NavSection[] = [];
  if (u.employee) {
    sections.push({
      title: "Mi jornada",
      items: [
        { href: "/", label: "Inicio", icon: "home" },
        { href: "/marcar", label: "Marcar jornada", icon: "fingerprint" },
        { href: "/asistencia", label: "Mi asistencia", icon: "clock" },
        { href: "/calendario", label: "Mi calendario", icon: "calendar" },
        { href: "/solicitudes", label: "Mis solicitudes", icon: "inbox" },
        { href: "/historial", label: "Mi historial", icon: "history" },
        { href: "/perfil", label: "Mi perfil", icon: "user" },
      ],
    });
  }
  const admin: NavItem[] = [];
  if (has("dashboard.view")) admin.push({ href: "/admin", label: "Dashboard", icon: "chart" });
  if (has("attendance.view_live")) admin.push({ href: "/admin/asistencia", label: "Asistencia en vivo", icon: "activity" });
  if (has("employees.view")) admin.push({ href: "/admin/colaboradores", label: "Colaboradores", icon: "users" });
  if (has("departments.manage")) admin.push({ href: "/admin/departamentos", label: "Departamentos", icon: "building" });
  if (has("schedules.manage")) admin.push({ href: "/admin/horarios", label: "Horarios", icon: "calendarClock" });
  if (has("requests.approve") || has("attendance.correct") || has("breaks.review")) admin.push({ href: "/admin/solicitudes", label: "Solicitudes", icon: "check" });
  if (has("incidents.view")) admin.push({ href: "/admin/incidencias", label: "Incidencias", icon: "alert" });
  if (has("reports.view")) admin.push({ href: "/admin/reportes", label: "Reportes", icon: "file" });
  if (has("audit.view")) admin.push({ href: "/admin/auditoria", label: "Auditoría", icon: "shield" });
  if (has("notifications.manage")) admin.push({ href: "/admin/notificaciones", label: "Notificaciones", icon: "bell" });
  if (has("settings.manage")) admin.push({ href: "/admin/configuracion", label: "Configuración", icon: "settings" });
  if (admin.length) sections.push({ title: "Administración", items: admin });
  return sections;
}
