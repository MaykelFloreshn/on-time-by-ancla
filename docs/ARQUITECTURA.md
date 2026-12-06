# Arquitectura técnica — ON TIME by Ancla

## Visión general

```
Navegador / PWA ──HTTPS──► ontime-web (Next.js 15, Node 22)
                             ├─ Páginas (Server Components): leen datos con permisos y alcance
                             ├─ API /api/*: toda escritura, validación Zod, permisos, auditoría
                             └─ Motor de asistencia (transacciones + bloqueo por colaborador)
                                         │
                                         ▼
                                  PostgreSQL 16 (volumen persistente)
                                         ▲
ontime-cron (cada 5 min) ────────────────┘  alertas, incompletas, ausencias, resumen diario
ontime-backup (diario) ── pg_dump ──► bucket S3 externo
```

Un solo código fuente da servicio a la interfaz y a la API, así que es un único servicio web. Los archivos (logotipo, fotografías, adjuntos) se guardan en PostgreSQL (`stored_files`, `bytea`). Así no dependen del disco efímero del contenedor y se respaldan junto con los datos. Los tipos reales de archivo se validan por firma, con tamaño limitado.

## Modelo de datos

Tablas (todas en `src/db/schema.ts`, migración en `drizzle/`):

| Dominio | Tablas |
|---|---|
| Seguridad | `users`, `roles`, `permissions`, `role_permissions`, `sessions`, `password_reset_tokens`, `audit_logs` |
| Organización | `employees`, `departments`, `positions`, `work_groups`, `work_group_members` |
| Horarios | `schedules`, `schedule_days`, `schedule_assignments`, `lunch_exceptions`, `geofences` |
| Asistencia | `attendance_days`, `attendance_events`, `lunch_records`, `break_records`, `external_activities` |
| Solicitudes | `leave_types`, `leave_requests`, `approvals`, `correction_requests` |
| Gestión | `incidents`, `notifications`, `notification_rules`, `company_settings`, `stored_files`, `automation_runs` |

Restricciones relevantes:
- `attendance_days (employee_id, work_date)` es único: una jornada por colaborador y día.
- **Índice único parcial:** solo una jornada **abierta** por colaborador (`status IN (WORKING, ON_LUNCH, ON_BREAK)`).
- **Índice único parcial:** solo un `CLOCK_IN` y un `CLOCK_OUT` **vigentes** (no anulados) por jornada.
- `client_request_id` único: idempotencia de marcaciones.
- `CHECK` en duraciones, días de la semana, rangos de fechas y destino único de cada asignación de horario. Un colaborador no puede ser su propio supervisor.
- Usuario y correo únicos sin distinguir mayúsculas.
- `incidents.dedupe_key` y `notifications.dedupe_key` únicos: las automatizaciones nunca duplican.
- Claves foráneas con `RESTRICT` sobre los registros de asistencia: no se puede borrar a un colaborador con historial (se desactiva).

## Motor de asistencia (`src/lib/attendance`)

- `calc.ts` es **puro**: a partir de los eventos vigentes de una jornada calcula el estado (máquina de estados), la presencia, el almuerzo, las salidas, el trabajo efectivo, la tardanza, la salida anticipada, las horas extra, el tiempo restante o excedido del almuerzo y la hora estimada de salida. Es la única fuente de verdad. Los totales guardados en `attendance_days` se **derivan** siempre de los eventos.
- `engine.ts`:
  - `punch()` toma `new Date()` del servidor, abre una transacción y bloquea la fila del colaborador (`SELECT … FOR UPDATE`). Después valida la transición, la modalidad autorizada, la geocerca según la política y los datos de actividad externa o salida temporal. Inserta el evento, recalcula, sincroniza incidencias, notifica y audita.
  - `applyCorrection()` agrega, reemplaza o anula eventos. **Nunca borra**: marca `voided_at`, `voided_by` y `void_reason`, y enlaza `corrects_event_id`. Valida la secuencia resultante; si es inválida, revierte todo.
  - `flagIncompleteDay()` marca la jornada abierta como `INCOMPLETE` sin inventar horas.

Máquina de estados:

```
NOT_STARTED ─CLOCK_IN─► WORKING ─LUNCH_START (1 vez)─► ON_LUNCH ─LUNCH_END─► WORKING
                          │  └─BREAK_START─► ON_BREAK ─BREAK_END─► WORKING
                          └─CLOCK_OUT─► CLOSED
```

## Seguridad

| Control | Implementación |
|---|---|
| Contraseñas | bcrypt (costo 12), política mínima, cambio obligatorio de las temporales |
| Sesiones | token aleatorio de 256 bits en cookie `HttpOnly; Secure; SameSite=Lax`; solo el SHA-256 en BD; expiración configurable; revocación individual y global |
| Bloqueo | intentos fallidos configurables → bloqueo temporal; bloqueo manual por RR. HH. |
| Autorización | permisos por rol en BD, verificados en cada API (`requirePermission`) y en cada página (`pageUser`); alcance de datos (`getScope`: supervisor → su equipo recursivo; colaborador → sí mismo) |
| CSRF | middleware: toda petición no-GET a `/api` exige un `Origin` igual al host |
| XSS | React escapa el contenido; CSP estricta; sin `dangerouslySetInnerHTML`; los archivos se sirven con `nosniff`, los PDF como descarga |
| Validación | Zod en todos los cuerpos y parámetros; el endpoint de marcación es `.strict()` y no acepta hora del cliente |
| Rate limiting | login (IP y usuario), recuperación, marcaciones, exportaciones |
| Inyección | consultas parametrizadas (Drizzle); CSV protegido contra inyección de fórmulas |
| Datos personales | coordenadas solo con consentimiento explícito y revocable; fotografías y adjuntos visibles solo para el propietario y su cadena de supervisión o RR. HH. |
| Auditoría | `audit_logs` con actor, acción, entidad, antes/después (sin secretos), IP y user-agent |

## Zona horaria

Todas las marcas de tiempo se guardan como `timestamptz` (UTC) tomadas del reloj del servidor. Las fechas laborales y los horarios se interpretan en `America/Tegucigalpa` con `date-fns-tz`. El servidor puede estar en cualquier zona y el cron de Railway (UTC) no afecta los cálculos.

## Decisiones y dependencias documentadas

- **Drizzle en lugar de Prisma:** ver README.
- **Correo:** SMTP opcional. Sin configuración, la recuperación por enlace y los correos quedan deshabilitados y se informa en la interfaz; no se simulan.
- **Monitoreo externo (Sentry u otro):** no incluido por falta de cuenta; los errores se registran en los logs de Railway.
- **Gotham:** tipografía con licencia, no incluida; se usa Montserrat como alternativa.
- **Ubicación:** la geolocalización del navegador puede falsificarse en dispositivos manipulados. Es un control disuasivo con trazabilidad, no una prueba forense.
- **Escalado:** el rate limiting en memoria asume una réplica. El resto del sistema (sesiones, bloqueos, idempotencia, deduplicación) vive en PostgreSQL y soporta varias réplicas.
