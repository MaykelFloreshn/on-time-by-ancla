import { api } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { dayDetail } from "@/lib/day-detail";
import { assertEmployeeAccess } from "@/lib/scope";
import { notFound } from "@/lib/errors";
import { zUuid } from "@/lib/validation";

export const dynamic = "force-dynamic";
export const GET = api(async (_req, ctx: { params: Promise<{ id: string }> }) => {
  const u = await requireUser();
  const id = zUuid.parse((await ctx.params).id);
  const d = await dayDetail(id);
  if (!d) throw notFound("Jornada no encontrada");
  await assertEmployeeAccess(u, d.day.employeeId);
  return { ...d, canCorrect: u.permissions.has("attendance.correct") && d.day.employeeId !== u.employee?.id, isOwn: d.day.employeeId === u.employee?.id, canDelete: u.permissions.has("attendance.delete") };
});
