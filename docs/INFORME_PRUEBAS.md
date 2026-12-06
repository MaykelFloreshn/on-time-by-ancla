# Informe de pruebas — ON TIME by Ancla

**Fecha:** 6 de diciembre de 2026 · **Versión:** 1.0.0
**Entorno:** Node.js 22 · PostgreSQL 16 real (no simulado) · build de producción de Next.js (`next build` + `next start`)

## Resumen

| Suite | Herramienta | Resultado |
|---|---|---|
| Integración del motor de asistencia, solicitudes y alcance de datos | Vitest contra PostgreSQL | **25 / 25 aprobadas** |
| End-to-end HTTP (autenticación, roles, CSRF, marcaciones, aprobaciones, correcciones, reportes, sesiones) | Script E2E contra el servidor de producción | **56 / 56 aprobadas** |
| Verificación de tipos (TypeScript estricto) | `tsc --noEmit` | Sin errores |
| Build de producción | `next build` | Exitoso |
| Flujo real en navegador (Chrome headless): login → marcar entrada → almuerzo → regreso | Playwright | Exitoso, sin errores de consola |
| Diseño responsive (1280, 1024, 768 y 390 px) en las 15 pantallas principales | Playwright | Sin desbordes horizontales |
| Respaldo y restauración | `pg_dump` / `pg_restore` | Restauración idéntica (633 eventos, 16 colaboradores) |
| Exportaciones | XLSX, PDF, CSV | Archivos válidos con datos reales |

Cómo reproducir: ver la sección *Pruebas* del README. El workflow `.github/workflows/ci.yml` ejecuta todo en cada push.

## Pruebas obligatorias (sección 22 del documento)

Horario de prueba: L–V 8:00–17:00, tolerancia 10 min, almuerzo flexible de 60 min.

| # | Escenario | Dónde se prueba | Resultado verificado |
|---|---|---|---|
| 1 | Ingresa puntualmente | Integración | Entrada 7:58 → tardanza 0, sin incidencia. Jornada 7:58–17:00 con almuerzo de 60 min → presencia 542 min, trabajado 482 min, esperado 480, extra 2 min. ✔ |
| 2 | Llega tarde | Integración | 8:25 → tardanza 25 min e incidencia *Tardanza*. 8:09 (dentro de tolerancia) → sin tardanza. ✔ |
| 3 | Trabaja remoto | Integración + E2E | Modalidad REMOTO, sin ubicación obligatoria, IP y user-agent auditados. Un colaborador sin modalidad presencial autorizada recibe 403. ✔ |
| 4 | Trabaja presencial | Integración | Dentro de la geocerca → INSIDE con coordenadas. Sin ubicación → incidencia *Ubicación no verificada* (política INCIDENT). Sin consentimiento → no se guardan coordenadas. Fuera de la geocerca con política BLOCK → 422, sin registro. Sin geocercas → no se exige ubicación. ✔ |
| 5 | Actividad externa | Integración | Exige tipo de actividad y descripción. Guarda cliente, proyecto y lugar. ✔ |
| 6 | Almuerzo de 45 min | Integración | 11:45 → 12:30 = 45 min, *Dentro del tiempo*, 15 min de referencia restantes, sin incidencia. ✔ |
| 7 | Almuerzo de 60 min | Integración | 60 min exactos → *Dentro del tiempo*, sin incidencia. ✔ |
| 8 | Almuerzo de 70 min | Integración | 70 min → exceso de 10 min, estado *Excedido*, incidencia de 10 min **sin sanción ni descuento**. El supervisor autoriza: estado *Exceso autorizado*, incidencia *Justificada*, minutos originales intactos. ✔ |
| — | Ejemplo del documento (Colaborador B) | Integración | 12:30 → 1:35 p. m. = 65 min, exceso 5 min. ✔ |
| — | Almuerzo flexible por nivel | Integración | Individual 45 min, departamento 30 min, excepción autorizada 90 min (prevalece). ✔ |
| 9 | Olvida marcar regreso | Integración | No puede cerrar la jornada durante el almuerzo (409). El cron envía una sola alerta de *almuerzo excedido* (sin duplicados). Al día siguiente marca entrada con normalidad y la jornada anterior pasa a **INCOMPLETA** sin inventar horas, con incidencia *Sin regreso de almuerzo*. RR. HH. agrega el regreso y la salida → jornada *Completa*, 480 min, incidencia *Resuelta*, eventos marcados como corrección. También: el cron marca incompleta una jornada abierta > 16 h. ✔ |
| 10 | Intenta marcar dos entradas | Integración + E2E | Secuencial → 409. **Seis peticiones simultáneas → exactamente 1 registro** (bloqueo transaccional). Reenvío con el mismo identificador → idempotente. La BD rechaza una segunda entrada vigente aunque se salte la API. ✔ |
| 11 | Solicita permiso | Integración + E2E | Se crean los pasos Supervisor → RR. HH. y se notifica al supervisor. ✔ |
| 12 | Administrador corrige una incidencia | Integración + E2E | Motivo obligatorio. El evento original se conserva **anulado** (hora original intacta, usuario, fecha y motivo). El nuevo evento enlaza al original. La tardanza se recalcula a 0 y la incidencia se resuelve sola. La auditoría guarda antes/después. Una corrección que rompe la secuencia se rechaza sin dejar rastros. ✔ |
| 13 | Supervisor aprueba una solicitud | Integración + E2E | RR. HH. no puede saltarse el nivel de supervisor; un supervisor ajeno y el propio colaborador reciben 403. Aprobación en orden → *Aprobada* y notificación. Las vacaciones aprobadas justifican la ausencia detectada; el *trabajo remoto extraordinario* habilita la modalidad en esa fecha. ✔ |
| 14 | Intenta acceder a información ajena | Integración + E2E | Colaborador → jornada ajena 403; corrección sobre jornada ajena 404. Supervisor → su equipo (directo e indirecto) sí, otro equipo 403. Un colaborador solo exporta su propia información. APIs administrativas → 403. ✔ |

## Seguridad (E2E HTTP)

- Rutas y APIs protegidas sin sesión → redirección / 401.
- Contraseña incorrecta → 401 genérico; bloqueo de cuenta tras intentos fallidos (423) y desbloqueo por RR. HH.
- Contraseña temporal obliga a cambiarla antes de operar; política de contraseñas.
- CSRF: POST sin `Origin` o desde otro origen → 403.
- Cabeceras CSP, `X-Frame-Options: DENY` y `nosniff`.
- El navegador no puede enviar la hora de la marcación (campo rechazado). La hora registrada coincide con la del servidor.
- RR. HH. no puede crear cuentas de Gerencia ni modificar la configuración general.
- Nadie corrige sus propias marcaciones como administrador.
- Al cerrar sesión, la sesión se revoca en el servidor.
- La ruta del cron rechaza peticiones sin el secreto; con el secreto ejecuta correctamente.

## Validaciones adicionales del motor

Secuencias inválidas rechazadas por el servidor: salida sin entrada, almuerzo sin jornada activa, regreso sin almuerzo, almuerzo durante una salida temporal, segundo almuerzo, salida durante almuerzo o salida temporal, doble salida. Cálculo de tiempo efectivo con salida personal: presencia 540, almuerzo 50 y salida 30 → trabajado 460 min. Salida anticipada de 90 min → incidencia.

## Defectos encontrados y corregidos durante las pruebas

1. **Ubicación no verificada sin geocercas:** las salidas presenciales sin coordenadas generaban la incidencia aunque no hubiera geocercas configuradas. Corregido en el motor y cubierto por una prueba nueva.
2. **"Movimientos de hoy" no se actualizaba** tras marcar hasta recargar la página. Corregido (refresco del servidor tras cada marcación) y verificado en el navegador.
3. **Desborde horizontal** del reloj a 1280 px y de la grilla semanal de horarios a 390 px. Corregidos y verificados en cuatro anchos de pantalla.
4. **Incompatibilidad de TypeScript 7** con Next.js 15: versión fijada en 5.9.

## Limitaciones conocidas

- **Correo (SMTP):** no se probó el envío real porque no hay cuenta. Sin SMTP la aplicación lo indica y no simula envíos.
- **Railway y GitHub:** no hubo acceso durante el desarrollo. La configuración (`railway.json`, `railway.cron.json`, `ops/backup`) sigue la documentación oficial de Railway, pero el primer despliegue debe validarse con la lista de `docs/DESPLIEGUE.md`.
- **Geolocalización:** se probó a nivel de servidor con coordenadas. La precisión real depende del dispositivo.
