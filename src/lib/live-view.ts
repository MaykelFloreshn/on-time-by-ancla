import type { LiveRow } from "./live";
import { LIVE_LABEL } from "./live";
import { EVENT_LABEL } from "./attendance/calc";

export function toLiveView(rows: LiveRow[]) {
  return rows.map((r) => ({
    employeeId: r.employeeId,
    fullName: r.fullName,
    photoFileId: r.photoFileId,
    departmentName: r.departmentName,
    positionName: r.positionName,
    mode: r.workMode ?? r.assignedMode,
    status: r.status,
    statusLabel: r.leaveName && r.status === "PERMISO" ? r.leaveName : LIVE_LABEL[r.status],
    clockInAt: r.day?.clockInAt?.toISOString() ?? null,
    lastEventLabel: r.day?.lastEventType ? EVENT_LABEL[r.day.lastEventType] : null,
    lastEventAt: r.day?.lastEventAt?.toISOString() ?? null,
    workedMinutes: r.workedMinutes,
    dayId: r.day?.id ?? null,
    extra: r.external ? [r.external.activityType, r.external.client].filter(Boolean).join(" · ") : null,
    late: r.day?.lateMinutes ?? 0,
  }));
}
