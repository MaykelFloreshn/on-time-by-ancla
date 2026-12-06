import { pageUser } from "@/lib/page-auth";
import { todaySnapshot } from "@/lib/attendance/snapshot";
import { PunchModule } from "@/components/punch-module";
import { fmtDate } from "@/lib/time";

export const dynamic = "force-dynamic";
export const metadata = { title: "Marcar jornada" };

export default async function Page() {
  const u = await pageUser("attendance.punch");
  if (!u.employee) return null;
  const snap = await todaySnapshot(u.employee.id);
  return (
    <div className="mx-auto max-w-2xl animate-fade-up">
      <div className="mb-5 text-center">
        <div className="text-sm text-ink-soft first-letter:uppercase">{fmtDate(new Date())}</div>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Marcar jornada</h1>
      </div>
      <PunchModule initial={snap} assignedMode={u.employee.workMode} hasConsent={!!u.employee.locationConsentAt} compact />
      <p className="mt-4 text-center text-xs text-ink-faint">La hora de cada marcación la asigna el servidor (zona America/Tegucigalpa), no tu dispositivo.</p>
    </div>
  );
}
