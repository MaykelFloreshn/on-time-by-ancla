import { asc } from "drizzle-orm";
import { db } from "@/db";
import { notificationRules } from "@/db/schema";
import { pageUser } from "@/lib/page-auth";
import { PageHeader } from "@/components/ui";
import { emailConfigured } from "@/lib/notifications/email";
import { RulesEditor } from "./rules";

export const dynamic = "force-dynamic";
export const metadata = { title: "Notificaciones" };

export default async function Page() {
  await pageUser("notifications.manage");
  const rules = await db.select().from(notificationRules).orderBy(asc(notificationRules.name));
  return (
    <div className="animate-fade-up">
      <PageHeader title="Notificaciones y automatizaciones" subtitle="Destinatarios, horarios, tipos de alerta y canales. Las automatizaciones corren cada 5 minutos en el servicio cron." />
      {!emailConfigured() && (
        <div className="mb-6 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-100">
          <b>Correo no configurado.</b> Las notificaciones internas funcionan con normalidad. Para enviar correos, define <code>SMTP_HOST</code>, <code>SMTP_PORT</code>, <code>SMTP_USER</code>, <code>SMTP_PASSWORD</code> y <code>SMTP_FROM</code> en Railway. Mientras tanto, los correos se marcan como “no enviados” (no se simulan).
        </div>
      )}
      <RulesEditor rules={JSON.parse(JSON.stringify(rules))} />
    </div>
  );
}
