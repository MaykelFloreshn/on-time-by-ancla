# ON TIME by Ancla

**Sistema integral de asistencia y control de jornadas laborales**
Propiedad de Ancla Latinoamérica en Honduras S. de R.L. — *Your time matters.*

Plataforma web (escritorio, tablet y teléfono, instalable como PWA). Con ella los colaboradores marcan entrada, almuerzo flexible, salidas temporales y salida, en modalidad presencial, remota o externa. Administración, RR. HH., supervisores y Gerencia gestionan horarios, solicitudes, incidencias, reportes y auditoría.

---

## Contenido

| Documento | Para quién |
|---|---|
| Este README | Equipo técnico: arquitectura, instalación local, scripts y variables |
| [`docs/DESPLIEGUE.md`](docs/DESPLIEGUE.md) | Conectar GitHub con Railway, servicios, cron, respaldos y publicación |
| [`docs/MANUAL_ADMINISTRACION.md`](docs/MANUAL_ADMINISTRACION.md) | Superadmin, Gerencia, RR. HH. y supervisores |
| [`docs/MANUAL_COLABORADOR.md`](docs/MANUAL_COLABORADOR.md) | Todos los colaboradores |
| [`docs/INFORME_PRUEBAS.md`](docs/INFORME_PRUEBAS.md) | Resultado de las pruebas obligatorias y de seguridad |
| [`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md) | Modelo de datos, motor de asistencia y decisiones técnicas |

---

## Stack

| Capa | Tecnología |
|---|---|
| Frontend | Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS · Lucide · Recharts |
| Backend | API en rutas de Next.js (Node.js 22) · validación con Zod · sesiones en base de datos |
| Base de datos | PostgreSQL 16 · **Drizzle ORM** con migraciones SQL versionadas (`/drizzle`) |
| Exportación | ExcelJS (.xlsx) · PDFKit (.pdf) · CSV con BOM |
| Correo | Nodemailer (SMTP), opcional y nunca simulado |
| Infraestructura | GitHub → Railway (servicio web + PostgreSQL + cron de automatizaciones + cron de respaldo) |

> **Sobre el ORM:** el documento pedía "Prisma ORM o equivalente". Se usa **Drizzle**, que es JavaScript puro y genera migraciones SQL legibles. Prisma depende de binarios que se descargan en tiempo de instalación. Drizzle funciona igual en Railway y en cualquier entorno, y permite expresar en el esquema las restricciones críticas: índices únicos parciales, `CHECK` y bloqueos `FOR UPDATE`.

## Requisitos locales

- Node.js 22 (`.nvmrc`) y npm
- PostgreSQL 16 en local

## Instalación local

```bash
git clone https://github.com/<organizacion>/on-time-by-ancla.git
cd on-time-by-ancla
npm ci
cp .env.example .env          # edita DATABASE_URL y SEED_ADMIN_PASSWORD
npm run db:migrate            # crea las tablas
npm run db:seed               # roles, permisos, departamentos, horario base, tipos de solicitud y Superadmin
npm run db:seed:demo          # OPCIONAL: 15 colaboradores y 2 semanas de jornadas de ejemplo (bloqueado en producción)
npm run dev                   # http://localhost:3000
```

Ingresa con el usuario `superadmin` y la contraseña definida en `SEED_ADMIN_PASSWORD`. El sistema pedirá cambiarla.
Los datos de demostración usan la contraseña `Demo12345ontime` para todos los usuarios, por ejemplo `maria.lopez` (Gerencia), `carlos.mejia` (RR. HH.), `jose.banegas` (Supervisor) y `andrea.castillo` (Colaborador).

## Scripts

| Script | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` / `npm start` | Build y arranque de producción |
| `npm run start:railway` | Alternativa de arranque en un solo paso (migraciones → seed → servidor). En Railway se usa *pre-deploy* + `npm start` |
| `npm run db:generate` | Genera una nueva migración SQL a partir de `src/db/schema.ts` |
| `npm run db:migrate` | Aplica migraciones pendientes |
| `npm run db:seed` | Datos iniciales de producción (idempotente, no crea colaboradores ficticios) |
| `npm run db:seed:demo` | Datos de demostración (se niega a correr con `NODE_ENV=production`) |
| `npm run cron:tick` | Ejecuta una vez las automatizaciones (alertas, jornadas sin cerrar, ausencias, resumen diario) |
| `npm run backup` | Respaldo lógico local verificado con `pg_dump` |
| `npm run typecheck` | Verificación de tipos |
| `npm test` | Pruebas de integración contra PostgreSQL real (`TEST_DATABASE_URL`) |
| `npm run test:e2e` | Pruebas E2E HTTP contra un servidor en ejecución |

## Variables de entorno

Documentadas en [`.env.example`](.env.example). Resumen:

| Variable | Obligatoria | Descripción |
|---|---|---|
| `DATABASE_URL` | Sí | Conexión PostgreSQL. En Railway: `${{Postgres.DATABASE_URL}}` |
| `APP_URL` | Sí | URL pública (enlaces de recuperación por correo) |
| `CRON_SECRET` | Sí* | Protege `POST /api/cron/tick` (*solo si se usa la ruta HTTP en lugar del servicio cron) |
| `SEED_ADMIN_USERNAME` / `SEED_ADMIN_EMAIL` / `SEED_ADMIN_NAME` / `SEED_ADMIN_PASSWORD` | Primer despliegue | Superadministrador inicial |
| `APP_TIMEZONE` | No | Por defecto `America/Tegucigalpa` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | No | Correo saliente. Sin ellas, el correo queda deshabilitado y se informa en la interfaz |
| `DATABASE_SSL`, `DB_POOL_MAX` | No | Ajustes de conexión |

Ninguna credencial se expone al navegador: no existen variables `NEXT_PUBLIC_*`.

## Estructura

```
src/
  app/
    (auth)/            login, recuperar, restablecer, cambiar-contrasena
    (app)/             vistas del colaborador: inicio, marcar, asistencia, calendario, historial, solicitudes, perfil, notificaciones
    (app)/admin/       dashboard, asistencia en vivo, colaboradores, departamentos, horarios, solicitudes, incidencias,
                       reportes, auditoría, notificaciones, configuración
    api/               API REST (auth, attendance, requests, admin/*, reports, files, cron, health)
  db/                  schema.ts (modelo relacional) + cliente
  lib/
    attendance/        calc.ts (cálculo puro), engine.ts (motor transaccional), snapshot.ts
    auth.ts            sesiones, contraseñas, permisos
    scope.ts           alcance de datos por rol (supervisor → su equipo)
    requests.ts        solicitudes, flujo de aprobación, correcciones, salidas, almuerzos
    automation.ts      automatizaciones periódicas
    reports.ts / export.ts
  components/          sistema visual (UI kit, módulo de marcación, tablas, gráficas)
drizzle/               migraciones SQL versionadas
scripts/               migrate, seed, seed-demo, cron-tick, backup
ops/backup/            servicio de respaldo lógico para Railway (pg_dump → bucket S3 compatible)
tests/                 integración (vitest) y E2E HTTP
docs/                  manuales, despliegue, arquitectura, informe de pruebas
```

## Pruebas

```bash
# Integración (crea y limpia una BD que debe contener "test" en su nombre)
TEST_DATABASE_URL=postgresql://usuario:clave@localhost:5432/ontime_test npm test

# E2E HTTP contra build de producción
npm run build
INSECURE_COOKIES=true CRON_SECRET=una-clave-larga-de-prueba npx next start -p 3200 &
E2E_BASE=http://localhost:3200 E2E_ADMIN_PASS=<clave del seed> npm run test:e2e
```

El workflow de GitHub Actions (`.github/workflows/ci.yml`) ejecuta los tipos, la integración, el build y la E2E en cada push y pull request.

## Identidad visual

- Colores: azul `#194169`, navy `#121D25`, blanco, gris claro `#F4F6F8`, gris secundario `#697586`.
- Tipografía: se declara `Gotham` como primera opción. Gotham es una fuente con licencia y no se incluye en el repositorio. Si Ancla tiene la licencia web, basta con agregar los `@font-face` en `src/app/globals.css`. Mientras tanto se usa **Montserrat**, la alternativa geométrica más cercana, autoalojada sin dependencias externas.
- El logotipo predeterminado combina el símbolo de Ancla Latam con el wordmark ON TIME. Se puede reemplazar desde **Configuración → Logotipo**.
