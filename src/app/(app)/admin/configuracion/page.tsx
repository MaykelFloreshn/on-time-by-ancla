import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { geofences, leaveTypes, permissions, rolePermissions, roles } from "@/db/schema";
import { pageUser } from "@/lib/page-auth";
import { getSettings } from "@/lib/settings";
import { PageHeader } from "@/components/ui";
import { emailConfigured } from "@/lib/notifications/email";
import { SettingsEditor } from "./editor";

export const dynamic = "force-dynamic";
export const metadata = { title: "Configuración" };

export default async function Page() {
  await pageUser("settings.manage");
  const [s, fences, types, rs, perms, rp] = await Promise.all([
    getSettings(),
    db.select().from(geofences).orderBy(asc(geofences.name)),
    db.select().from(leaveTypes).orderBy(asc(leaveTypes.name)),
    db.select().from(roles).orderBy(asc(roles.rank)),
    db.select().from(permissions).orderBy(asc(permissions.key)),
    db.select({ roleId: rolePermissions.roleId, key: permissions.key }).from(rolePermissions).innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId)),
  ]);
  const matrix = rs.map((r) => ({ key: r.key, name: r.name, perms: rp.filter((x) => x.roleId === r.id).map((x) => x.key) }));
  return (
    <div className="animate-fade-up">
      <PageHeader title="Configuración" subtitle="Identidad, políticas de asistencia, geocercas, tipos de solicitud y permisos." />
      <SettingsEditor data={JSON.parse(JSON.stringify({ s, fences, types, matrix, perms, email: emailConfigured() }))} />
    </div>
  );
}
