# Despliegue — GitHub + Railway

Flujo oficial: **Desarrollo local → GitHub (`on-time-by-ancla`) → Railway → Producción.**
Cada cambio que se fusiona en `main` se despliega automáticamente mediante la integración GitHub–Railway.

> ON TIME se despliega en su **propio proyecto de Railway** y con su **propia base de datos**. No toca los repositorios, servicios ni bases de datos de Ancla Content ni de Administración.

---

## 0. Antes de empezar (pendiente de confirmar con TI)

Durante el desarrollo no hubo acceso a la cuenta de GitHub ni a la de Railway de Ancla. Por eso no se revisó cómo están desplegados Ancla Content y Administración. Antes de publicar, confirma:

1. **Organización de GitHub** donde vivirá el repositorio. Usa la misma que Ancla Content y Administración.
2. **Workspace de Railway** y plan (Hobby o Pro). Los respaldos nativos de volumen y la recuperación a un punto en el tiempo (PITR) requieren el plan **Pro** (ver sección 6).
3. **Dominio**, por ejemplo `ontime.ancla.com` o `ontime.anclalatam.com`, y quién administra su DNS.
4. **Cuenta SMTP** para correos (opcional; sin ella el correo queda deshabilitado).

---

## 1. Crear el repositorio en GitHub

```bash
# Desde la carpeta del proyecto (ya contiene historial git)
gh repo create <organizacion>/on-time-by-ancla --private --source=. --remote=origin
git push -u origin main
git checkout -b develop && git push -u origin develop
```

Recomendado en **Settings → Branches → Branch protection** para `main`:
- Requerir pull request antes de fusionar.
- Requerir que el check **CI / verificar** pase (`.github/workflows/ci.yml`).
- No permitir *force push*.

Ramas: `develop` para integrar, `feature/*` para cambios y `main` para producción.

---

## 2. Crear el proyecto en Railway

1. **New Project → Deploy from GitHub repo** y elige `on-time-by-ancla`. Esto crea el servicio **web**.
2. En el mismo proyecto: **New → Database → PostgreSQL**. Se crea el servicio `Postgres` con su volumen persistente.
3. Renombra el servicio web a `ontime-web`.

> **Configuración en el panel, no en archivos.** Railway marcó *Config as Code* como obsoleto y los servicios nuevos ya no pueden usarlo, por eso toda la configuración se hace en **Settings** de cada servicio.

### 2.1 Servicio web (`on-time-by-ancla`)

| Ajuste (Settings) | Valor |
|---|---|
| Source | `MaykelFloreshn/on-time-by-ancla`, rama `main`, *auto deploy* activado |
| Build | automático (Railpack detecta Node 22 por `.nvmrc`; ejecuta `npm run build`) |
| **Pre-deploy command** | `npm run db:migrate && npm run db:seed` (si falla, la versión nueva no se publica) |
| Custom start command | `npm start` |
| Healthcheck path | `/api/health` |
| Restart policy | On Failure |

**Variables** (pestaña *Variables*):

| Variable | Valor |
|---|---|
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` (red privada) |
| `APP_URL` | `https://<dominio>` |
| `CRON_SECRET` | resultado de `openssl rand -hex 32` |
| `SEED_ADMIN_USERNAME` | `superadmin` (o el que defina TI) |
| `SEED_ADMIN_EMAIL` | correo de TI |
| `SEED_ADMIN_NAME` | nombre del responsable |
| `SEED_ADMIN_PASSWORD` | *(opcional; ver 2.3)* |
| `NODE_ENV` | `production` |
| `APP_TIMEZONE` | `America/Tegucigalpa` |
| `SMTP_*` | *(opcional)* |

**Settings → Networking → Generate Domain** o **Custom Domain** (crea el registro CNAME que indica Railway). Railway sirve HTTPS automáticamente y la aplicación envía HSTS en producción.

### 2.2 Servicio `ontime-automatizaciones` (cron)

Ejecuta alertas de almuerzo, entrada pendiente, jornada sin cerrar, detección de ausencias, marcado de jornadas incompletas y el resumen diario de Gerencia.

1. **New Service → GitHub Repo** con el mismo repositorio. Renómbralo `ontime-automatizaciones`.
2. Settings → **Custom start command:** `npm run cron:tick` · **Cron schedule:** `*/5 * * * *` (Railway usa UTC; la lógica usa America/Tegucigalpa).
3. Variables: `DATABASE_URL=${{Postgres.DATABASE_URL}}`, `NODE_ENV=production`, `APP_TIMEZONE=America/Tegucigalpa` y, si se usa correo, las mismas `SMTP_*`.
4. Sin dominio público (servicio no expuesto). En **Cron Runs** se ve cada ejecución y el botón *Run now*.

Cada ejecución termina sola. Todas las automatizaciones son idempotentes, así que una ejecución repetida o retrasada no duplica alertas.

> Alternativa: un programador externo puede llamar `POST https://<dominio>/api/cron/tick` con la cabecera `x-cron-secret: <CRON_SECRET>`.

### 2.3 Credenciales iniciales seguras

Al primer arranque, el seed crea el **Superadministrador** si no existe ninguno:

- Si `SEED_ADMIN_PASSWORD` está definida, se usa esa contraseña.
- Si está vacía, se genera una aleatoria y se imprime **una sola vez** en los *Deploy Logs* de `ontime-web`.

En ambos casos el sistema **obliga a cambiarla en el primer ingreso**. Luego, elimina `SEED_ADMIN_PASSWORD` de las variables.

---

## 3. Despliegue automático

- Railway despliega cada push a la rama configurada (**Settings → Source → Branch: `main`**).
- Activa **Wait for CI** (si tu plan lo muestra) para que Railway espere a que GitHub Actions pase antes de desplegar.
- Las migraciones se aplican en el arranque y son transaccionales. Si una falla, el servicio no arranca, el *healthcheck* falla y Railway mantiene la versión anterior en línea.
- Las marcaciones viven en PostgreSQL (volumen persistente), no en el contenedor. Reinicios y nuevos despliegues no pierden datos.

### Separación de entornos

| Entorno | Rama | Base de datos | Notas |
|---|---|---|---|
| Desarrollo | local | PostgreSQL local | `.env` local, datos de demostración permitidos |
| Staging (recomendado) | `develop` | Postgres propio del entorno *staging* de Railway | Crear con **Environments → New Environment** |
| Producción | `main` | Postgres de producción | Nunca cargar `db:seed:demo` |

### Cambios de base de datos

```bash
# 1. Edita src/db/schema.ts
npm run db:generate -- --name descripcion_del_cambio   # genera drizzle/000X_*.sql
npm run db:migrate                                    # aplica en local
git add drizzle src/db/schema.ts && git commit
```

Revisa siempre el SQL generado antes de fusionar. No edites migraciones que ya se aplicaron en producción.

---

## 4. Seguridad en producción

- HTTPS por Railway y HSTS de la aplicación.
- Cookies de sesión `HttpOnly`, `Secure` y `SameSite=Lax`. En la base de datos solo se guarda el hash del token.
- Protección CSRF por verificación de `Origin` en toda petición que modifica datos.
- Cabeceras CSP, `X-Frame-Options: DENY` y `nosniff`.
- Rate limiting en login, marcaciones, recuperación y exportaciones. Bloqueo de cuenta configurable.
- **Base de datos:** usa la URL privada (`${{Postgres.DATABASE_URL}}`). No publiques el *TCP Proxy* de Postgres salvo para mantenimiento puntual, y desactívalo después.
- El rate limiting en memoria asume una réplica. Si se escala horizontalmente, el bloqueo de cuentas sigue funcionando porque vive en PostgreSQL.

---

## 5. Logs y monitoreo de errores

- **Logs:** pestaña *Deployments → View Logs* de cada servicio. Los errores no controlados de la API se registran con el prefijo `[api]`, el cron con `[cron]` y el correo con `[email]`.
- **Salud:** `GET /api/health` responde `{"status":"ok","db":"ok"}` o `503` si la base de datos no responde.
- **Alertas:** configura notificaciones de despliegues fallidos en Railway (*Project Settings → Notifications* o *Webhooks*).
- **Auditoría funcional:** módulo *Auditoría* dentro de la aplicación.
- *Opcional:* integrar Sentry u otro servicio externo. No está incluido porque no se proporcionó cuenta (no se simuló).

---

## 6. Respaldos de la base de datos (independientes de GitHub)

Se recomiendan dos capas complementarias.

### 6.1 Respaldos nativos de Railway (requiere plan Pro)

En el servicio **Postgres → Backups**, programa respaldos **diarios, semanales y mensuales**. Si tu plan lo permite, activa también **Point-in-Time Recovery**. Estos respaldos se restauran desde la misma pestaña.

> Limitación: si se elimina el volumen, se eliminan también sus respaldos. Por eso existe la capa 6.2.

### 6.2 Respaldo lógico externo (incluido en el repositorio)

`ops/backup/` contiene un servicio cron que ejecuta `pg_dump` (formato *custom*, comprimido). Verifica que el archivo se pueda leer, lo sube a un **bucket compatible con S3** fuera de Railway (AWS S3, Cloudflare R2, Backblaze B2 u otro) y aplica la retención configurada.

1. **New Service → GitHub Repo** con el mismo repositorio. Renómbralo `ontime-respaldo`.
2. Variables: agrega `RAILWAY_DOCKERFILE_PATH=ops/backup/Dockerfile` para que use ese Dockerfile. Settings → **Cron schedule:** `30 8 * * *` (2:30 a. m. en Tegucigalpa).
3. Variables:

| Variable | Valor |
|---|---|
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
| `BACKUP_S3_BUCKET` | nombre del bucket |
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | credenciales con permiso de escritura solo en ese bucket |
| `BACKUP_S3_ENDPOINT` | endpoint S3 (obligatorio si no es AWS) |
| `AWS_DEFAULT_REGION` | región (por defecto `us-east-1`) |
| `BACKUP_RETENTION_DAYS` | por defecto `30` |

Sin bucket configurado, el servicio termina con error explícito. Nunca reporta un respaldo que no existe.

### 6.3 Restaurar

```bash
# Restaurar un respaldo lógico en una base de datos vacía (por ejemplo, un Postgres nuevo de Railway)
pg_restore --no-owner --no-privileges -d "$DATABASE_URL_DESTINO" ontime-AAAA-MM-DDTHH-MM-SSZ.dump
```

Este procedimiento se probó durante el desarrollo: respaldo → restauración en una base nueva → mismos conteos de registros. Practica la restauración al menos una vez por trimestre en el entorno *staging*.

Para un respaldo manual puntual desde una computadora con PostgreSQL 16: `DATABASE_URL=... npm run backup`.

---

## 7. Lista de verificación de salida a producción

- [ ] Repositorio privado creado con protección de rama `main` y CI en verde.
- [ ] Proyecto de Railway `on-time-by-ancla` con `on-time-by-ancla` (web), `Postgres`, `ontime-automatizaciones` (y `ontime-respaldo`).
- [ ] Variables configuradas; `CRON_SECRET` aleatorio; ningún secreto en el repositorio.
- [ ] Dominio con HTTPS activo y `APP_URL` correcto.
- [ ] Primer ingreso del Superadministrador y cambio de contraseña. `SEED_ADMIN_PASSWORD` eliminada.
- [ ] Logotipo, razón social, almuerzo general y políticas revisadas en **Configuración**.
- [ ] Geocerca(s) de oficina creadas si se validará la ubicación presencial.
- [ ] Horarios y asignaciones por departamento revisados.
- [ ] Colaboradores dados de alta (credenciales temporales entregadas de forma segura).
- [ ] Respaldos programados (6.1 y/o 6.2) y una restauración de prueba realizada.
- [ ] SMTP configurado (opcional) y prueba de "¿Olvidaste tu contraseña?".
- [ ] Prueba piloto con un departamento antes del lanzamiento general.


---

## 8. Estado del despliegue inicial (6 de diciembre de 2026)

| Elemento | Estado |
|---|---|
| Repositorio | `MaykelFloreshn/on-time-by-ancla` (rama `main`) |
| Proyecto Railway | `on-time-by-ancla` (independiente de los demás proyectos) |
| URL | **https://ontime.anclalatam.com** (también https://on-time-by-ancla-production.up.railway.app) |
| PostgreSQL | En línea, con volumen persistente; migraciones y datos iniciales aplicados |
| Automatizaciones | Cada 5 minutos; primera ejecución correcta |
| Respaldos | Pendiente de habilitar (sección 6) |
| Correo SMTP | Pendiente (opcional) |
| Dominio propio | `ontime.anclalatam.com` con HTTPS. DNS en Wix: CNAME `ontime` → `decc5ixt.up.railway.app` y TXT `_railway-verify.ontime` |
