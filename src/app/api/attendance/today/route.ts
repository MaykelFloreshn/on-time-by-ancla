import { api } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { forbidden } from "@/lib/errors";
import { todaySnapshot } from "@/lib/attendance/snapshot";

export const dynamic = "force-dynamic";
export const GET = api(async () => {
  const u = await requirePermission("attendance.view_own");
  if (!u.employee) throw forbidden("Tu usuario no tiene perfil de colaborador");
  return todaySnapshot(u.employee.id);
});
