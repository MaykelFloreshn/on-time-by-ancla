import { desc, eq } from "drizzle-orm";
import { Bell } from "lucide-react";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { pageUser } from "@/lib/page-auth";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { NotificationList } from "./list";

export const dynamic = "force-dynamic";
export const metadata = { title: "Notificaciones" };

export default async function Page() {
  const u = await pageUser();
  const rows = await db.select().from(notifications).where(eq(notifications.userId, u.userId)).orderBy(desc(notifications.createdAt)).limit(150);
  return (
    <div className="animate-fade-up">
      <PageHeader title="Notificaciones" subtitle="Alertas de asistencia, solicitudes e incidencias." />
      <Card>{rows.length ? <NotificationList items={JSON.parse(JSON.stringify(rows))} /> : <EmptyState icon={Bell} title="No tienes notificaciones" />}</Card>
    </div>
  );
}
