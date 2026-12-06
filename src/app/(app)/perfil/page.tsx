import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { User, ShieldCheck, MonitorSmartphone, MapPin } from "lucide-react";
import { db } from "@/db";
import { employees, sessions } from "@/db/schema";
import { pageUser } from "@/lib/page-auth";
import { Card, CardHeader, KeyValue, PageHeader, Avatar } from "@/components/ui";
import { ChangePasswordForm } from "@/components/change-password-form";
import { ProfileActions, SessionList } from "./profile-actions";
import { fmtDate } from "@/lib/time";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mi perfil" };
const MODE = { PRESENCIAL: "Presencial", REMOTO: "Remoto", EXTERNO: "Externo" } as const;
const WT = { TIEMPO_COMPLETO: "Tiempo completo", MEDIO_TIEMPO: "Medio tiempo", POR_TURNOS: "Por turnos", ESPECIAL: "Especial" } as const;

export default async function Page() {
  const u = await pageUser();
  const [emp] = u.employee ? await db.select().from(employees).where(eq(employees.id, u.employee.id)) : [];
  const ss = await db.select().from(sessions).where(and(eq(sessions.userId, u.userId), isNull(sessions.revokedAt), gt(sessions.expiresAt, new Date()))).orderBy(desc(sessions.lastSeenAt));
  return (
    <div className="animate-fade-up">
      <PageHeader title="Mi perfil" />
      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        <div className="space-y-6">
          <Card className="p-6 text-center">
            <Avatar name={u.employee?.fullName ?? u.username} fileId={u.employee?.photoFileId} size={96} className="mx-auto" />
            <div className="mt-4 text-lg font-semibold">{u.employee?.fullName ?? u.username}</div>
            <div className="text-sm text-ink-soft">{u.employee?.positionName ?? "—"} · {u.employee?.departmentName ?? "—"}</div>
            <div className="mt-1 text-xs text-ink-faint">@{u.username} · {u.role.name}</div>
            {u.employee && <ProfileActions hasConsent={!!u.employee.locationConsentAt} />}
          </Card>
          <Card>
            <CardHeader title="Datos laborales" icon={User} />
            <div className="px-6 pb-6">
              <KeyValue items={[
                { label: "Código", value: emp?.employeeCode ?? "—" },
                { label: "Correo", value: u.email },
                { label: "Contratación", value: emp ? fmtDate(emp.hireDate, undefined, "d MMM yyyy") : "—" },
                { label: "Jornada", value: emp ? WT[emp.workdayType] : "—" },
                { label: "Modalidad", value: emp ? MODE[emp.workMode] : "—" },
                { label: "Modalidades permitidas", value: emp ? emp.allowedModes.map((m) => MODE[m]).join(", ") : "—" },
              ]} />
            </div>
          </Card>
          <Card>
            <CardHeader title="Ubicación" icon={MapPin} subtitle={u.employee?.locationConsentAt ? "Consentimiento otorgado: se guardan coordenadas al marcar entrada/salida presencial." : "Sin consentimiento: no se guardan coordenadas."} />
          </Card>
        </div>
        <div className="space-y-6">
          <Card id="seguridad">
            <CardHeader title="Cambiar contraseña" icon={ShieldCheck} subtitle="Al cambiarla se cerrarán tus otras sesiones." />
            <div className="max-w-md px-6 pb-6"><ChangePasswordForm /></div>
          </Card>
          <Card>
            <CardHeader title="Sesiones activas" icon={MonitorSmartphone} />
            <SessionList current={u.sessionId} sessions={JSON.parse(JSON.stringify(ss.map((s) => ({ id: s.id, userAgent: s.userAgent, ip: s.ip, lastSeenAt: s.lastSeenAt, persistent: s.persistent }))))} />
          </Card>
        </div>
      </div>
    </div>
  );
}
