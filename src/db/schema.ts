/**
 * ON TIME by Ancla — Modelo relacional (PostgreSQL / Drizzle ORM)
 *
 * - Todas las marcas de tiempo son `timestamptz` tomadas del reloj del SERVIDOR.
 * - Las fechas laborales (`work_date`) son DATE en la zona oficial America/Tegucigalpa.
 * - Los registros de asistencia nunca se borran ni se sobrescriben: las correcciones
 *   anulan (void) el evento original y agregan uno nuevo con trazabilidad.
 */
import { sql } from "drizzle-orm";
import {
  pgTable,
  pgEnum,
  uuid,
  text,
  varchar,
  integer,
  boolean,
  timestamp,
  date,
  doublePrecision,
  jsonb,
  primaryKey,
  uniqueIndex,
  index,
  customType,
  check,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
});

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const createdAt = () => ts("created_at").notNull().defaultNow();
const updatedAt = () =>
  ts("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

// ───────────────────────── Enums ─────────────────────────
export const userStatus = pgEnum("user_status", ["ACTIVE", "LOCKED", "DISABLED"]);
export const workMode = pgEnum("work_mode", ["PRESENCIAL", "REMOTO", "EXTERNO"]);
export const workdayType = pgEnum("workday_type", ["TIEMPO_COMPLETO", "MEDIO_TIEMPO", "POR_TURNOS", "ESPECIAL"]);
export const dayStatus = pgEnum("day_status", ["WORKING", "ON_LUNCH", "ON_BREAK", "CLOSED", "INCOMPLETE"]);
export const eventType = pgEnum("event_type", [
  "CLOCK_IN",
  "LUNCH_START",
  "LUNCH_END",
  "BREAK_START",
  "BREAK_END",
  "CLOCK_OUT",
]);
export const eventSource = pgEnum("event_source", ["EMPLOYEE", "ADMIN_CORRECTION", "SYSTEM"]);
export const geofenceResult = pgEnum("geofence_result", ["NOT_REQUIRED", "INSIDE", "OUTSIDE", "UNAVAILABLE"]);
export const lunchStatus = pgEnum("lunch_status", ["ACTIVE", "WITHIN", "EXCEEDED", "AUTHORIZED"]);
export const breakType = pgEnum("break_type", ["TRAMITE", "COMPRA", "REUNION", "PERSONAL", "TRABAJO", "OTRO"]);
export const authorizationStatus = pgEnum("authorization_status", ["NOT_REQUIRED", "PENDING", "APPROVED", "REJECTED"]);
export const requestStatus = pgEnum("request_status", ["PENDING", "APPROVED", "REJECTED", "CANCELLED"]);
export const approvalLevel = pgEnum("approval_level", ["SUPERVISOR", "HR", "MANAGEMENT"]);
export const approvalDecision = pgEnum("approval_decision", ["PENDING", "APPROVED", "REJECTED", "SKIPPED"]);
export const incidentType = pgEnum("incident_type", [
  "LATE",
  "EARLY_LEAVE",
  "LUNCH_EXCEEDED",
  "MISSING_LUNCH_RETURN",
  "MISSING_BREAK_RETURN",
  "UNCLOSED_DAY",
  "ABSENCE",
  "LOCATION_UNVERIFIED",
  "BREAK_UNAUTHORIZED",
  "OTHER",
]);
export const incidentStatus = pgEnum("incident_status", ["OPEN", "JUSTIFIED", "RESOLVED", "DISMISSED"]);
export const correctionStatus = pgEnum("correction_status", ["PENDING", "APPROVED", "REJECTED", "CANCELLED"]);
export const locationPolicy = pgEnum("location_policy", ["ALLOW", "INCIDENT", "BLOCK"]);

// ───────────────────────── Roles y permisos ─────────────────────────
export const roles = pgTable("roles", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: varchar("key", { length: 40 }).notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  rank: integer("rank").notNull().default(0),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const permissions = pgTable("permissions", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: varchar("key", { length: 80 }).notNull().unique(),
  description: text("description").notNull(),
});

export const rolePermissions = pgTable(
  "role_permissions",
  {
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
    permissionId: uuid("permission_id")
      .notNull()
      .references(() => permissions.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.roleId, t.permissionId] })],
);

// ───────────────────────── Archivos (persisten en Postgres) ─────────────────────────
export const storedFiles = pgTable("stored_files", {
  id: uuid("id").primaryKey().defaultRandom(),
  filename: text("filename").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  data: bytea("data").notNull(),
  isPublic: boolean("is_public").notNull().default(false),
  ownerEmployeeId: uuid("owner_employee_id"),
  uploadedById: uuid("uploaded_by_id"),
  createdAt: createdAt(),
});

// ───────────────────────── Usuarios y sesiones ─────────────────────────
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    username: varchar("username", { length: 60 }).notNull(),
    email: varchar("email", { length: 160 }).notNull(),
    passwordHash: text("password_hash").notNull(),
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id),
    status: userStatus("status").notNull().default("ACTIVE"),
    mustChangePassword: boolean("must_change_password").notNull().default(false),
    failedLoginCount: integer("failed_login_count").notNull().default(0),
    lockedUntil: ts("locked_until"),
    lastLoginAt: ts("last_login_at"),
    passwordChangedAt: ts("password_changed_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("users_username_lower_uq").on(sql`lower(${t.username})`),
    uniqueIndex("users_email_lower_uq").on(sql`lower(${t.email})`),
    index("users_role_idx").on(t.roleId),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenHash: text("token_hash").notNull().unique(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
    expiresAt: ts("expires_at").notNull(),
    revokedAt: ts("revoked_at"),
    ip: text("ip"),
    userAgent: text("user_agent"),
    persistent: boolean("persistent").notNull().default(false),
  },
  (t) => [index("sessions_user_idx").on(t.userId), index("sessions_expires_idx").on(t.expiresAt)],
);

export const passwordResetTokens = pgTable("password_reset_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  tokenHash: text("token_hash").notNull().unique(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: ts("expires_at").notNull(),
  usedAt: ts("used_at"),
  createdAt: createdAt(),
});

// ───────────────────────── Organización ─────────────────────────
export const departments = pgTable(
  "departments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: varchar("name", { length: 120 }).notNull(),
    description: text("description"),
    lunchMinutes: integer("lunch_minutes"),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("departments_name_uq").on(sql`lower(${t.name})`),
    check("departments_lunch_chk", sql`${t.lunchMinutes} IS NULL OR (${t.lunchMinutes} BETWEEN 0 AND 240)`),
  ],
);

export const positions = pgTable(
  "positions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: varchar("name", { length: 120 }).notNull(),
    departmentId: uuid("department_id").references(() => departments.id, { onDelete: "set null" }),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("positions_name_dept_uq").on(sql`lower(${t.name})`, t.departmentId)],
);

export const workGroups = pgTable("work_groups", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 120 }).notNull().unique(),
  description: text("description"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const employees = pgTable(
  "employees",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "restrict" }),
    employeeCode: varchar("employee_code", { length: 30 }).notNull().unique(),
    fullName: varchar("full_name", { length: 160 }).notNull(),
    photoFileId: uuid("photo_file_id").references(() => storedFiles.id, { onDelete: "set null" }),
    phone: varchar("phone", { length: 40 }),
    departmentId: uuid("department_id").references(() => departments.id, { onDelete: "set null" }),
    positionId: uuid("position_id").references(() => positions.id, { onDelete: "set null" }),
    supervisorId: uuid("supervisor_id").references((): AnyPgColumn => employees.id, { onDelete: "set null" }),
    hireDate: date("hire_date", { mode: "string" }).notNull(),
    workdayType: workdayType("workday_type").notNull().default("TIEMPO_COMPLETO"),
    workMode: workMode("work_mode").notNull().default("PRESENCIAL"),
    allowedModes: workMode("allowed_modes").array().notNull().default(sql`ARRAY['PRESENCIAL']::work_mode[]`),
    lunchMinutesOverride: integer("lunch_minutes_override"),
    locationConsentAt: ts("location_consent_at"),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("employees_dept_idx").on(t.departmentId),
    index("employees_supervisor_idx").on(t.supervisorId),
    index("employees_active_idx").on(t.active),
    check("employees_lunch_chk", sql`${t.lunchMinutesOverride} IS NULL OR (${t.lunchMinutesOverride} BETWEEN 0 AND 240)`),
    check("employees_not_self_supervisor", sql`${t.supervisorId} IS NULL OR ${t.supervisorId} <> ${t.id}`),
  ],
);

export const workGroupMembers = pgTable(
  "work_group_members",
  {
    workGroupId: uuid("work_group_id")
      .notNull()
      .references(() => workGroups.id, { onDelete: "cascade" }),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.workGroupId, t.employeeId] })],
);

// ───────────────────────── Horarios ─────────────────────────
export const schedules = pgTable(
  "schedules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: varchar("name", { length: 120 }).notNull().unique(),
    description: text("description"),
    toleranceMinutes: integer("tolerance_minutes").notNull().default(10),
    lunchMinutes: integer("lunch_minutes").notNull().default(60),
    isSpecial: boolean("is_special").notNull().default(false),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("schedules_tol_chk", sql`${t.toleranceMinutes} BETWEEN 0 AND 240`),
    check("schedules_lunch_chk", sql`${t.lunchMinutes} BETWEEN 0 AND 240`),
  ],
);

export const scheduleDays = pgTable(
  "schedule_days",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    scheduleId: uuid("schedule_id")
      .notNull()
      .references(() => schedules.id, { onDelete: "cascade" }),
    weekday: integer("weekday").notNull(), // 0=domingo … 6=sábado
    isWorkday: boolean("is_workday").notNull().default(true),
    startTime: varchar("start_time", { length: 5 }), // HH:mm local
    endTime: varchar("end_time", { length: 5 }),
    includesLunch: boolean("includes_lunch").notNull().default(true),
  },
  (t) => [
    uniqueIndex("schedule_days_uq").on(t.scheduleId, t.weekday),
    check("schedule_days_weekday_chk", sql`${t.weekday} BETWEEN 0 AND 6`),
  ],
);

export const scheduleAssignments = pgTable(
  "schedule_assignments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    scheduleId: uuid("schedule_id")
      .notNull()
      .references(() => schedules.id, { onDelete: "cascade" }),
    employeeId: uuid("employee_id").references(() => employees.id, { onDelete: "cascade" }),
    departmentId: uuid("department_id").references(() => departments.id, { onDelete: "cascade" }),
    workGroupId: uuid("work_group_id").references(() => workGroups.id, { onDelete: "cascade" }),
    startDate: date("start_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("sa_employee_idx").on(t.employeeId),
    index("sa_department_idx").on(t.departmentId),
    index("sa_group_idx").on(t.workGroupId),
    check(
      "sa_one_target_chk",
      sql`(CASE WHEN ${t.employeeId} IS NULL THEN 0 ELSE 1 END + CASE WHEN ${t.departmentId} IS NULL THEN 0 ELSE 1 END + CASE WHEN ${t.workGroupId} IS NULL THEN 0 ELSE 1 END) = 1`,
    ),
    check("sa_dates_chk", sql`${t.endDate} IS NULL OR ${t.endDate} >= ${t.startDate}`),
  ],
);

export const lunchExceptions = pgTable(
  "lunch_exceptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    startDate: date("start_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }).notNull(),
    minutes: integer("minutes").notNull(),
    reason: text("reason").notNull(),
    createdById: uuid("created_by_id").references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    index("lunch_exc_emp_idx").on(t.employeeId, t.startDate),
    check("lunch_exc_min_chk", sql`${t.minutes} BETWEEN 0 AND 480`),
  ],
);

export const geofences = pgTable("geofences", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 120 }).notNull(),
  latitude: doublePrecision("latitude").notNull(),
  longitude: doublePrecision("longitude").notNull(),
  radiusMeters: integer("radius_meters").notNull().default(150),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// ───────────────────────── Asistencia ─────────────────────────
export const attendanceDays = pgTable(
  "attendance_days",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    workDate: date("work_date", { mode: "string" }).notNull(),
    workMode: workMode("work_mode").notNull(),
    status: dayStatus("status").notNull().default("WORKING"),
    scheduleId: uuid("schedule_id").references(() => schedules.id, { onDelete: "set null" }),
    scheduledStart: ts("scheduled_start"),
    scheduledEnd: ts("scheduled_end"),
    toleranceMinutes: integer("tolerance_minutes").notNull().default(0),
    expectedMinutes: integer("expected_minutes").notNull().default(0),
    lunchAllowedMinutes: integer("lunch_allowed_minutes").notNull().default(60),
    clockInAt: ts("clock_in_at"),
    clockOutAt: ts("clock_out_at"),
    presenceMinutes: integer("presence_minutes").notNull().default(0),
    workedMinutes: integer("worked_minutes").notNull().default(0),
    lunchMinutes: integer("lunch_minutes").notNull().default(0),
    breakMinutes: integer("break_minutes").notNull().default(0),
    lateMinutes: integer("late_minutes").notNull().default(0),
    earlyLeaveMinutes: integer("early_leave_minutes").notNull().default(0),
    overtimeMinutes: integer("overtime_minutes").notNull().default(0),
    lastEventType: eventType("last_event_type"),
    lastEventAt: ts("last_event_at"),
    flaggedAt: ts("flagged_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("attendance_days_emp_date_uq").on(t.employeeId, t.workDate),
    index("attendance_days_date_idx").on(t.workDate),
    index("attendance_days_status_idx").on(t.status),
    // Un colaborador no puede tener dos jornadas abiertas al mismo tiempo.
    uniqueIndex("attendance_days_one_open_uq")
      .on(t.employeeId)
      .where(sql`${t.status} IN ('WORKING','ON_LUNCH','ON_BREAK')`),
  ],
);

export const attendanceEvents = pgTable(
  "attendance_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    attendanceDayId: uuid("attendance_day_id")
      .notNull()
      .references(() => attendanceDays.id, { onDelete: "restrict" }),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    type: eventType("type").notNull(),
    occurredAt: ts("occurred_at").notNull(),
    recordedAt: ts("recorded_at").notNull().defaultNow(),
    timezone: varchar("timezone", { length: 60 }).notNull().default("America/Tegucigalpa"),
    workMode: workMode("work_mode").notNull(),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    accuracyMeters: doublePrecision("accuracy_meters"),
    geofenceResult: geofenceResult("geofence_result").notNull().default("NOT_REQUIRED"),
    geofenceId: uuid("geofence_id").references(() => geofences.id, { onDelete: "set null" }),
    notes: text("notes"),
    ip: text("ip"),
    userAgent: text("user_agent"),
    source: eventSource("source").notNull().default("EMPLOYEE"),
    createdById: uuid("created_by_id").references(() => users.id),
    clientRequestId: varchar("client_request_id", { length: 80 }).unique(),
    correctsEventId: uuid("corrects_event_id").references((): AnyPgColumn => attendanceEvents.id),
    voidedAt: ts("voided_at"),
    voidedById: uuid("voided_by_id").references(() => users.id),
    voidReason: text("void_reason"),
  },
  (t) => [
    index("events_emp_time_idx").on(t.employeeId, t.occurredAt),
    index("events_day_idx").on(t.attendanceDayId),
    index("events_type_idx").on(t.type),
    // Garantía a nivel de base de datos: una sola entrada y una sola salida vigentes por jornada.
    uniqueIndex("events_one_clock_in_out_uq")
      .on(t.attendanceDayId, t.type)
      .where(sql`${t.voidedAt} IS NULL AND ${t.type} IN ('CLOCK_IN','CLOCK_OUT')`),
  ],
);

export const lunchRecords = pgTable(
  "lunch_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    attendanceDayId: uuid("attendance_day_id")
      .notNull()
      .references(() => attendanceDays.id, { onDelete: "cascade" }),
    startEventId: uuid("start_event_id")
      .notNull()
      .unique()
      .references(() => attendanceEvents.id),
    endEventId: uuid("end_event_id").references(() => attendanceEvents.id),
    startAt: ts("start_at").notNull(),
    endAt: ts("end_at"),
    allowedMinutes: integer("allowed_minutes").notNull(),
    usedMinutes: integer("used_minutes"),
    excessMinutes: integer("excess_minutes"),
    status: lunchStatus("status").notNull().default("ACTIVE"),
    authorizedById: uuid("authorized_by_id").references(() => users.id),
    authorizedAt: ts("authorized_at"),
    authorizationNote: text("authorization_note"),
  },
  (t) => [index("lunch_day_idx").on(t.attendanceDayId), index("lunch_status_idx").on(t.status)],
);

export const breakRecords = pgTable(
  "break_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    attendanceDayId: uuid("attendance_day_id")
      .notNull()
      .references(() => attendanceDays.id, { onDelete: "cascade" }),
    startEventId: uuid("start_event_id")
      .notNull()
      .unique()
      .references(() => attendanceEvents.id),
    endEventId: uuid("end_event_id").references(() => attendanceEvents.id),
    startAt: ts("start_at").notNull(),
    endAt: ts("end_at"),
    breakType: breakType("break_type").notNull(),
    reason: text("reason").notNull(),
    countsAsWork: boolean("counts_as_work").notNull().default(false),
    usedMinutes: integer("used_minutes"),
    authorizationStatus: authorizationStatus("authorization_status").notNull().default("NOT_REQUIRED"),
    reviewedById: uuid("reviewed_by_id").references(() => users.id),
    reviewedAt: ts("reviewed_at"),
    reviewNote: text("review_note"),
  },
  (t) => [index("break_day_idx").on(t.attendanceDayId), index("break_auth_idx").on(t.authorizationStatus)],
);

export const externalActivities = pgTable("external_activities", {
  id: uuid("id").primaryKey().defaultRandom(),
  attendanceDayId: uuid("attendance_day_id")
    .notNull()
    .unique()
    .references(() => attendanceDays.id, { onDelete: "cascade" }),
  activityType: varchar("activity_type", { length: 60 }).notNull(),
  client: varchar("client", { length: 160 }),
  project: varchar("project", { length: 160 }),
  location: varchar("location", { length: 200 }),
  description: text("description").notNull(),
  createdAt: createdAt(),
});

// ───────────────────────── Solicitudes y aprobaciones ─────────────────────────
export const leaveTypes = pgTable("leave_types", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: varchar("code", { length: 40 }).notNull().unique(),
  name: varchar("name", { length: 120 }).notNull(),
  description: text("description"),
  approvalLevels: approvalLevel("approval_levels").array().notNull().default(sql`ARRAY['SUPERVISOR','HR']::approval_level[]`),
  requiresTime: boolean("requires_time").notNull().default(false),
  requiresAttachment: boolean("requires_attachment").notNull().default(false),
  justifiesAbsence: boolean("justifies_absence").notNull().default(true),
  grantsWorkMode: workMode("grants_work_mode"),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const leaveRequests = pgTable(
  "leave_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    leaveTypeId: uuid("leave_type_id")
      .notNull()
      .references(() => leaveTypes.id),
    startDate: date("start_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }).notNull(),
    startTime: varchar("start_time", { length: 5 }),
    endTime: varchar("end_time", { length: 5 }),
    reason: text("reason").notNull(),
    description: text("description"),
    attachmentFileId: uuid("attachment_file_id").references(() => storedFiles.id, { onDelete: "set null" }),
    status: requestStatus("status").notNull().default("PENDING"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("leave_emp_date_idx").on(t.employeeId, t.startDate),
    index("leave_status_idx").on(t.status),
    check("leave_dates_chk", sql`${t.endDate} >= ${t.startDate}`),
  ],
);

export const approvals = pgTable(
  "approvals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => leaveRequests.id, { onDelete: "cascade" }),
    stepOrder: integer("step_order").notNull(),
    level: approvalLevel("level").notNull(),
    decision: approvalDecision("decision").notNull().default("PENDING"),
    decidedById: uuid("decided_by_id").references(() => users.id),
    decidedAt: ts("decided_at"),
    comment: text("comment"),
  },
  (t) => [
    uniqueIndex("approvals_req_step_uq").on(t.requestId, t.stepOrder),
    index("approvals_level_decision_idx").on(t.level, t.decision),
  ],
);

export const correctionRequests = pgTable(
  "correction_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    attendanceDayId: uuid("attendance_day_id")
      .notNull()
      .references(() => attendanceDays.id, { onDelete: "restrict" }),
    eventType: eventType("event_type").notNull(),
    targetEventId: uuid("target_event_id").references(() => attendanceEvents.id),
    requestedAt: ts("requested_at").notNull(),
    reason: text("reason").notNull(),
    status: correctionStatus("status").notNull().default("PENDING"),
    requestedById: uuid("requested_by_id").references(() => users.id),
    reviewedById: uuid("reviewed_by_id").references(() => users.id),
    reviewedAt: ts("reviewed_at"),
    reviewNote: text("review_note"),
    appliedEventId: uuid("applied_event_id").references(() => attendanceEvents.id),
    createdAt: createdAt(),
  },
  (t) => [index("corr_status_idx").on(t.status), index("corr_emp_idx").on(t.employeeId)],
);

// ───────────────────────── Incidencias ─────────────────────────
export const incidents = pgTable(
  "incidents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    attendanceDayId: uuid("attendance_day_id").references(() => attendanceDays.id, { onDelete: "set null" }),
    workDate: date("work_date", { mode: "string" }).notNull(),
    type: incidentType("type").notNull(),
    minutes: integer("minutes"),
    description: text("description").notNull(),
    status: incidentStatus("status").notNull().default("OPEN"),
    resolvedById: uuid("resolved_by_id").references(() => users.id),
    resolvedAt: ts("resolved_at"),
    resolution: text("resolution"),
    dedupeKey: varchar("dedupe_key", { length: 200 }).notNull().unique(),
    createdAt: createdAt(),
  },
  (t) => [
    index("incidents_emp_date_idx").on(t.employeeId, t.workDate),
    index("incidents_status_idx").on(t.status),
    index("incidents_type_idx").on(t.type),
  ],
);

// ───────────────────────── Notificaciones ─────────────────────────
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: varchar("type", { length: 40 }).notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    link: text("link"),
    readAt: ts("read_at"),
    emailStatus: varchar("email_status", { length: 20 }),
    dedupeKey: varchar("dedupe_key", { length: 200 }).unique(),
    createdAt: createdAt(),
  },
  (t) => [index("notifications_user_read_idx").on(t.userId, t.readAt)],
);

export const notificationRules = pgTable("notification_rules", {
  id: uuid("id").primaryKey().defaultRandom(),
  type: varchar("type", { length: 40 }).notNull().unique(),
  name: text("name").notNull(),
  enabled: boolean("enabled").notNull().default(true),
  inApp: boolean("in_app").notNull().default(true),
  email: boolean("email").notNull().default(false),
  notifyEmployee: boolean("notify_employee").notNull().default(true),
  notifySupervisor: boolean("notify_supervisor").notNull().default(false),
  recipientRoles: text("recipient_roles").array().notNull().default(sql`ARRAY[]::text[]`),
  thresholdMinutes: integer("threshold_minutes"),
  sendTime: varchar("send_time", { length: 5 }),
  updatedAt: updatedAt(),
});

// ───────────────────────── Auditoría / Config ─────────────────────────
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorUserId: uuid("actor_user_id").references(() => users.id),
    action: varchar("action", { length: 60 }).notNull(),
    entity: varchar("entity", { length: 60 }),
    entityId: text("entity_id"),
    before: jsonb("before"),
    after: jsonb("after"),
    ip: text("ip"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
  },
  (t) => [
    index("audit_created_idx").on(t.createdAt),
    index("audit_actor_idx").on(t.actorUserId),
    index("audit_entity_idx").on(t.entity, t.entityId),
    index("audit_action_idx").on(t.action),
  ],
);

export const companySettings = pgTable(
  "company_settings",
  {
    id: integer("id").primaryKey().default(1),
    companyName: text("company_name").notNull().default("Ancla Latinoamérica en Honduras S. de R.L."),
    productName: text("product_name").notNull().default("ON TIME by Ancla"),
    logoFileId: uuid("logo_file_id").references(() => storedFiles.id, { onDelete: "set null" }),
    timezone: varchar("timezone", { length: 60 }).notNull().default("America/Tegucigalpa"),
    defaultLunchMinutes: integer("default_lunch_minutes").notNull().default(60),
    lunchWarningMinutes: integer("lunch_warning_minutes").notNull().default(10),
    presencialLocationPolicy: locationPolicy("presencial_location_policy").notNull().default("INCIDENT"),
    personalBreakNeedsApproval: boolean("personal_break_needs_approval").notNull().default(true),
    entryPendingAlertMinutes: integer("entry_pending_alert_minutes").notNull().default(15),
    unclosedDayAlertMinutes: integer("unclosed_day_alert_minutes").notNull().default(60),
    autoFlagOpenDayHours: integer("auto_flag_open_day_hours").notNull().default(16),
    sessionHours: integer("session_hours").notNull().default(12),
    persistentSessionDays: integer("persistent_session_days").notNull().default(30),
    maxLoginAttempts: integer("max_login_attempts").notNull().default(5),
    lockMinutes: integer("lock_minutes").notNull().default(15),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("company_settings_singleton", sql`${t.id} = 1`),
    check("company_lunch_chk", sql`${t.defaultLunchMinutes} BETWEEN 0 AND 240`),
  ],
);

export const automationRuns = pgTable("automation_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: varchar("key", { length: 200 }).notNull().unique(),
  createdAt: createdAt(),
});

// Tipos útiles
export type User = typeof users.$inferSelect;
export type Employee = typeof employees.$inferSelect;
export type AttendanceDay = typeof attendanceDays.$inferSelect;
export type AttendanceEvent = typeof attendanceEvents.$inferSelect;
export type CompanySettings = typeof companySettings.$inferSelect;
export type EventType = (typeof eventType.enumValues)[number];
export type WorkMode = (typeof workMode.enumValues)[number];
export type DayStatus = (typeof dayStatus.enumValues)[number];
export type IncidentType = (typeof incidentType.enumValues)[number];
export type ApprovalLevel = (typeof approvalLevel.enumValues)[number];
export type BreakType = (typeof breakType.enumValues)[number];
