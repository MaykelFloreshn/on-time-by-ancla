import { eq } from "drizzle-orm";
import { db } from "@/db";
import { correctionRequests, leaveRequests, leaveTypes } from "@/db/schema";
import { pageUser } from "@/lib/page-auth";
import { listCorrections, listLeaveRequests } from "@/lib/requests-query";
import { PageHeader, Card, CardHeader } from "@/components/ui";
import { MyRequests } from "./my-requests";
import { PencilLine } from "lucide-react";
import { fmtDateTime } from "@/lib/time";
import { EVENT_LABEL } from "@/lib/attendance/calc";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mis solicitudes" };
const CS: Record<string, string> = { PENDING: "Pendiente", APPROVED: "Aplicada", REJECTED: "Rechazada", CANCELLED: "Cancelada" };

export default async function Page() {
  const u = await pageUser("requests.create");
  if (!u.employee) return null;
  const [reqs, types, corrs] = await Promise.all([
    listLeaveRequests(eq(leaveRequests.employeeId, u.employee.id)),
    db.select().from(leaveTypes).where(eq(leaveTypes.active, true)).orderBy(leaveTypes.name),
    listCorrections(eq(correctionRequests.employeeId, u.employee.id)),
  ]);
  return (
    <div className="animate-fade-up space-y-6">
      <PageHeader title="Mis solicitudes" subtitle="Permisos, vacaciones, trabajo remoto extraordinario, cambios de horario y más." />
      <MyRequests requests={JSON.parse(JSON.stringify(reqs))} types={JSON.parse(JSON.stringify(types))} />
      {corrs.length > 0 && (
        <Card>
          <CardHeader title="Mis solicitudes de corrección" icon={PencilLine} />
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead><tr><th>Jornada</th><th>Movimiento</th><th>Hora propuesta</th><th>Motivo</th><th>Estado</th><th>Revisión</th></tr></thead>
              <tbody>
                {corrs.map(({ c, workDate }) => (
                  <tr key={c.id}><td>{workDate}</td><td>{EVENT_LABEL[c.eventType]}</td><td>{fmtDateTime(c.requestedAt)}</td><td className="max-w-xs truncate">{c.reason}</td><td>{CS[c.status]}</td><td className="text-ink-soft">{c.reviewNote ?? "—"}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
