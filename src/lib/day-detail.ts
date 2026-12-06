import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { attendanceDays, attendanceEvents, breakRecords, correctionRequests, employees, externalActivities, incidents, lunchRecords, users } from "@/db/schema";
import { alias } from "drizzle-orm/pg-core";

export async function dayDetail(dayId: string) {
  const [day] = await db.select({ d: attendanceDays, name: employees.fullName }).from(attendanceDays).innerJoin(employees, eq(employees.id, attendanceDays.employeeId)).where(eq(attendanceDays.id, dayId));
  if (!day) return null;
  const creator = alias(users, "creator");
  const voider = alias(users, "voider");
  const events = await db
    .select({ e: attendanceEvents, createdBy: creator.username, voidedBy: voider.username })
    .from(attendanceEvents)
    .leftJoin(creator, eq(creator.id, attendanceEvents.createdById))
    .leftJoin(voider, eq(voider.id, attendanceEvents.voidedById))
    .where(eq(attendanceEvents.attendanceDayId, dayId))
    .orderBy(asc(attendanceEvents.occurredAt), asc(attendanceEvents.recordedAt));
  const [lunches, breaks, incs, ext, corrs] = await Promise.all([
    db.select().from(lunchRecords).where(eq(lunchRecords.attendanceDayId, dayId)),
    db.select().from(breakRecords).where(eq(breakRecords.attendanceDayId, dayId)),
    db.select().from(incidents).where(eq(incidents.attendanceDayId, dayId)),
    db.select().from(externalActivities).where(eq(externalActivities.attendanceDayId, dayId)),
    db.select().from(correctionRequests).where(eq(correctionRequests.attendanceDayId, dayId)),
  ]);
  return {
    day: day.d,
    employeeName: day.name,
    events: events.map((x) => ({
      id: x.e.id,
      type: x.e.type,
      occurredAt: x.e.occurredAt,
      recordedAt: x.e.recordedAt,
      source: x.e.source,
      workMode: x.e.workMode,
      geofenceResult: x.e.geofenceResult,
      hasLocation: x.e.latitude != null,
      notes: x.e.notes,
      voidedAt: x.e.voidedAt,
      voidReason: x.e.voidReason,
      createdBy: x.createdBy,
      voidedBy: x.voidedBy,
      correctsEventId: x.e.correctsEventId,
    })),
    lunches,
    breaks,
    incidents: incs,
    external: ext[0] ?? null,
    corrections: corrs,
  };
}
export type DayDetail = NonNullable<Awaited<ReturnType<typeof dayDetail>>>;
