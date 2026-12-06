/**
 * Catálogo de permisos y matriz inicial por rol.
 * Los permisos se guardan en BD (roles/permissions/role_permissions) y se validan SIEMPRE en el backend.
 */
export const PERMISSIONS = {
  "attendance.punch": "Registrar sus propias marcaciones",
  "attendance.view_own": "Ver su propio historial",
  "requests.create": "Crear solicitudes propias",
  "dashboard.view": "Ver dashboard administrativo (según alcance)",
  "attendance.view_live": "Ver asistencia en vivo (según alcance)",
  "attendance.view_all": "Ver asistencia de toda la organización",
  "attendance.correct": "Corregir marcaciones y aprobar correcciones",
  "attendance.delete": "Eliminar jornadas de asistencia con justificación (solo Superadministrador)",
  "breaks.review": "Revisar salidas temporales del equipo",
  "lunch.authorize": "Autorizar excesos de almuerzo",
  "employees.view": "Ver colaboradores (según alcance)",
  "employees.manage": "Crear, editar y desactivar colaboradores",
  "users.reset_password": "Restablecer contraseñas y desbloquear cuentas",
  "users.assign_privileged_roles": "Asignar roles de Gerencia, RR. HH. y Superadministrador",
  "departments.manage": "Administrar departamentos y cargos",
  "schedules.manage": "Administrar horarios, asignaciones y excepciones",
  "requests.approve": "Aprobar solicitudes (según nivel y alcance)",
  "incidents.view": "Ver incidencias (según alcance)",
  "incidents.manage": "Resolver y justificar incidencias",
  "reports.view": "Ver y exportar reportes (según alcance)",
  "audit.view": "Ver bitácora de auditoría",
  "notifications.manage": "Configurar reglas de notificación",
  "settings.manage": "Configuración general, logo, geocercas y roles",
} as const;

export type PermissionKey = keyof typeof PERMISSIONS;

export const ROLE_KEYS = ["SUPERADMIN", "GERENCIA", "RRHH", "SUPERVISOR", "COLABORADOR"] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];

const BASE: PermissionKey[] = ["attendance.punch", "attendance.view_own", "requests.create"];

export const ROLE_DEFINITIONS: Record<RoleKey, { name: string; description: string; rank: number; permissions: PermissionKey[] }> = {
  SUPERADMIN: {
    name: "Superadministrador",
    description: "Control completo de la plataforma.",
    rank: 100,
    permissions: Object.keys(PERMISSIONS) as PermissionKey[],
  },
  GERENCIA: {
    name: "Gerencia General",
    description: "Dashboard general, reportes, asistencia y autorizaciones.",
    rank: 80,
    permissions: [
      ...BASE,
      "dashboard.view",
      "attendance.view_live",
      "attendance.view_all",
      "breaks.review",
      "lunch.authorize",
      "employees.view",
      "requests.approve",
      "incidents.view",
      "reports.view",
      "audit.view",
    ],
  },
  RRHH: {
    name: "Recursos Humanos",
    description: "Colaboradores, horarios, solicitudes, permisos e incidencias.",
    rank: 60,
    permissions: [
      ...BASE,
      "dashboard.view",
      "attendance.view_live",
      "attendance.view_all",
      "attendance.correct",
      "breaks.review",
      "lunch.authorize",
      "employees.view",
      "employees.manage",
      "users.reset_password",
      "departments.manage",
      "schedules.manage",
      "requests.approve",
      "incidents.view",
      "incidents.manage",
      "reports.view",
      "notifications.manage",
    ],
  },
  SUPERVISOR: {
    name: "Supervisor",
    description: "Control de asistencia de sus equipos.",
    rank: 40,
    permissions: [
      ...BASE,
      "dashboard.view",
      "attendance.view_live",
      "breaks.review",
      "lunch.authorize",
      "employees.view",
      "requests.approve",
      "incidents.view",
      "reports.view",
    ],
  },
  COLABORADOR: {
    name: "Colaborador",
    description: "Acceso individual a sus marcaciones, historial y solicitudes.",
    rank: 10,
    permissions: [...BASE],
  },
};

/** Permisos que solo puede tener el Superadministrador (no se pueden otorgar a otros roles). */
export const SUPERADMIN_ONLY: PermissionKey[] = ["settings.manage", "users.assign_privileged_roles", "attendance.delete"];

/** Roles que solo SUPERADMIN (users.assign_privileged_roles) puede asignar. */
export const PRIVILEGED_ROLES: RoleKey[] = ["SUPERADMIN", "GERENCIA", "RRHH"];
