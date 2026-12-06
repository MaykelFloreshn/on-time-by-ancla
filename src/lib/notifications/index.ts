import { and, eq, inArray, isNull } from "drizzle-orm";
import { db, type DbOrTx } from "@/db";
import { employees, notificationRules, notifications, roles, users } from "@/db/schema";
import { sendEmail } from "./email";

export const NOTIFICATION_TYPES = {
  ENTRY_PENDING: "Entrada pendiente",
  LATE: "Tardanza",
  LUNCH_NEAR: "Almuerzo próximo a exceder su duración",
  LUNCH_EXCEEDED: "Almuerzo excedido",
  DAY_UNCLOSED: "Jornada sin cerrar",
  REQUEST_PENDING: "Solicitud pendiente de aprobación",
  REQUEST_APPROVED: "Solicitud aprobada",
  REQUEST_REJECTED: "Solicitud rechazada",
  INCIDENT_NEW: "Incidencia nueva",
  BREAK_PENDING: "Salida temporal por revisar",
  DAILY_SUMMARY: "Resumen diario para Gerencia",
} as const;
export type NotificationType = keyof typeof NOTIFICATION_TYPES;

type NotifyInput = {
  type: NotificationType;
  employeeId?: string | null; // colaborador relacionado
  title: string;
  body: string;
  link?: string;
  dedupeBase?: string; // evita notificaciones repetidas
  extraUserIds?: string[]; // destinatarios explícitos (p.ej. aprobador de una solicitud)
  forceEmployee?: boolean;
};

/** Crea notificaciones internas según la regla configurada. Devuelve cuántas se crearon. */
export async function notify(tx: DbOrTx, input: NotifyInput): Promise<number> {
  const [rule] = await tx.select().from(notificationRules).where(eq(notificationRules.type, input.type));
  if (rule && !rule.enabled) return 0;
  const recipients = new Set<string>(input.extraUserIds ?? []);

  if (input.employeeId) {
    const [emp] = await tx.select({ userId: employees.userId, supervisorId: employees.supervisorId }).from(employees).where(eq(employees.id, input.employeeId));
    if (emp && (input.forceEmployee || (rule?.notifyEmployee ?? true))) recipients.add(emp.userId);
    if (emp?.supervisorId && rule?.notifySupervisor) {
      const [sup] = await tx.select({ userId: employees.userId }).from(employees).where(eq(employees.id, emp.supervisorId));
      if (sup) recipients.add(sup.userId);
    }
  }
  if (rule?.recipientRoles?.length) {
    const rs = await tx
      .select({ id: users.id })
      .from(users)
      .innerJoin(roles, eq(roles.id, users.roleId))
      .where(and(inArray(roles.key, rule.recipientRoles), eq(users.status, "ACTIVE")));
    rs.forEach((r) => recipients.add(r.id));
  }
  if (!recipients.size) return 0;
  const inApp = rule?.inApp ?? true;
  const email = rule?.email ?? false;
  if (!inApp && !email) return 0;

  const rows = [...recipients].map((userId) => ({
    userId,
    type: input.type,
    title: input.title,
    body: input.body,
    link: input.link,
    readAt: inApp ? null : new Date(),
    emailStatus: email ? "PENDING" : null,
    dedupeKey: input.dedupeBase ? `${input.dedupeBase}:${userId}`.slice(0, 200) : null,
  }));
  const inserted = await tx.insert(notifications).values(rows).onConflictDoNothing().returning({ id: notifications.id });
  return inserted.length;
}

/** Envía correos pendientes (se llama después de cada commit relevante y en el cron). */
export async function dispatchPendingEmails(limit = 50) {
  const pending = await db
    .select({ id: notifications.id, title: notifications.title, body: notifications.body, email: users.email })
    .from(notifications)
    .innerJoin(users, eq(users.id, notifications.userId))
    .where(eq(notifications.emailStatus, "PENDING"))
    .limit(limit);
  for (const n of pending) {
    const status = await sendEmail(n.email, `ON TIME by Ancla — ${n.title}`, `${n.body}\n\n— ON TIME by Ancla`);
    await db.update(notifications).set({ emailStatus: status }).where(eq(notifications.id, n.id));
  }
  return pending.length;
}

export async function unreadCount(userId: string) {
  const r = await db.$count(notifications, and(eq(notifications.userId, userId), isNull(notifications.readAt)));
  return r;
}
