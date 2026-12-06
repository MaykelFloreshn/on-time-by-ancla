# Manual de administración — ON TIME by Ancla

Para Superadministrador, Gerencia General, Recursos Humanos y Supervisores.

---

## 1. Roles y alcance

| Rol | Puede |
|---|---|
| **Superadministrador** | Todo, incluida la Configuración (logotipo, políticas, geocercas, tipos de solicitud, matriz de permisos) y la asignación de roles privilegiados. |
| **Gerencia General** | Dashboard de toda la organización, asistencia en vivo, reportes, auditoría, aprobaciones de nivel Gerencia, autorización de almuerzos. |
| **Recursos Humanos** | Colaboradores, departamentos, horarios, solicitudes (nivel RR. HH.), correcciones de marcaciones, incidencias, reglas de notificación, restablecimiento de contraseñas. |
| **Supervisor** | Solo **su equipo** (directo e indirecto): dashboard, asistencia en vivo, aprobaciones de nivel Supervisor, revisión de salidas temporales, autorización de almuerzos y reportes. |
| **Colaborador** | Sus propias marcaciones, historial y solicitudes. |

Los permisos se validan **en el servidor**. Ocultar un botón no es la protección; la API rechaza la acción. Nadie puede aprobar, corregir ni resolver **sus propios** registros. El Superadministrador puede ajustar la matriz en **Configuración → Roles y permisos**.

## 2. Puesta en marcha (orden recomendado)

1. **Configuración** (Superadmin): logotipo, razón social, almuerzo general, política de ubicación, alertas y seguridad de sesiones.
2. **Geocercas** (opcional): crea la ubicación de cada oficina con un radio de 100–200 m. Sin geocercas activas no se valida ubicación.
3. **Departamentos y cargos:** ya vienen precargados los siete sugeridos. Edítalos, desactívalos o agrega nuevos. Puedes fijar una duración de almuerzo por departamento.
4. **Horarios:** el *Horario general* (L–V 8:00–17:00, sábado libre, almuerzo flexible de 60 min, tolerancia de 10 min) está asignado a todos los departamentos. Crea horarios especiales, sábados laborales o turnos, y asígnalos.
5. **Colaboradores:** alta de cada persona (sección 3).
6. **Reglas de notificación:** destinatarios y umbrales (sección 9).

## 3. Colaboradores

**Colaboradores → Nuevo colaborador.** Datos: nombre, código, correo, usuario, departamento, cargo, supervisor, fecha de contratación, tipo de jornada, rol de acceso, modalidad asignada, modalidades permitidas, almuerzo individual (opcional) y grupos de trabajo.

Al guardar se muestra **una sola vez** la contraseña temporal. Entrégala por un canal seguro. El colaborador deberá cambiarla al ingresar.

En la ficha del colaborador puedes:
- **Editar** sus datos.
- **Restablecer contraseña:** genera una temporal nueva y cierra todas sus sesiones.
- **Desbloquear:** si la cuenta se bloqueó por intentos fallidos.
- **Desactivar / Reactivar:** no puede ingresar ni marcar, pero su historial se conserva íntegro.
- Ver estadísticas, historial de 60 días e incidencias.
- Gestionar **excepciones de almuerzo** (p. ej. 90 min un día específico).
- **Registrar jornada omitida** si no marcó entrada.

> RR. HH. no puede crear ni modificar cuentas de Gerencia, RR. HH. o Superadministrador. Eso lo hace solo el Superadministrador.

## 4. Horarios

- **Días laborales y horas** de entrada y salida por día. Si la salida es menor que la entrada, se interpreta como un turno que termina al día siguiente.
- **Tolerancia:** minutos de gracia. Una entrada dentro de la tolerancia no es tardanza. Fuera de ella, la tardanza se cuenta desde la hora de entrada.
- **Almuerzo flexible permitido:** se controla por duración, nunca por hora fija.
- **Asignación** por colaborador, grupo de trabajo o departamento, con vigencia (desde/hasta). Prioridad: colaborador > grupo > departamento. Dentro de cada nivel prevalece la más reciente.

**Duración de almuerzo aplicada** (de mayor a menor prioridad): excepción autorizada → duración individual → departamento → horario → valor general de la empresa.

**Cálculos de cada jornada:**
- *Presencia* = salida − entrada.
- *Tiempo trabajado efectivo* = presencia − almuerzo − salidas temporales personales.
- *Tardanza*, *salida anticipada* (fuera de tolerancia), *horas extra* = trabajado − jornada esperada (la esperada es la duración del horario menos el almuerzo permitido).
- *Ausencia:* día laboral sin marcaciones y sin permiso aprobado. El sistema la detecta al día siguiente.

## 5. Asistencia en vivo y dashboard

- **Dashboard:** tarjetas (total, presentes, remotos, en almuerzo, externos, ausentes, tardanzas, finalizadas), gráficas (tendencia, modalidades, puntualidad semanal, horas por departamento, incidencias) y la tabla del día. Filtra por fechas, departamento, colaborador y modalidad. Se actualiza cada 30 s.
- **Asistencia en vivo:** quién está almorzando ahora (inicio, tiempo transcurrido, permitido y estado, con color de alerta), los almuerzos excedidos del día (con botón **Autorizar exceso**) y el estado de cada colaborador. Toca una fila para ver la jornada.

## 6. Solicitudes y aprobaciones

**Solicitudes → Por aprobar** muestra solo lo que **a ti** te toca decidir según el nivel actual:
- Flujo configurable por tipo: Supervisor → RR. HH. → Gerencia. Si el colaborador no tiene supervisor, ese paso se omite.
- Rechazar exige un motivo. El colaborador recibe una notificación de cada decisión.
- Al aprobarse, las vacaciones y ausencias justificadas **justifican las ausencias** de esas fechas. *Trabajo remoto extraordinario* y *Trabajo externo* **habilitan esa modalidad** en esas fechas.

Otras pestañas:
- **Correcciones** (RR. HH.): solicitudes de corrección de los colaboradores. Al aprobarlas se aplican automáticamente.
- **Salidas temporales** (supervisores): aprobar o rechazar salidas personales. Una salida rechazada genera la incidencia *Salida no autorizada*.

## 7. Correcciones de marcaciones

Desde cualquier jornada (historial del colaborador, incidencias o asistencia en vivo) → **Ver / corregir**:
- **Agregar movimiento** faltante (p. ej. regreso de almuerzo o salida).
- **Corregir hora** de un movimiento.
- **Anular** un movimiento erróneo.

El motivo es **obligatorio**. El registro original **nunca se borra**: queda tachado como *anulado*, con tu usuario, la fecha y el motivo. La corrección queda marcada como *Corregido por …*. Todo queda en Auditoría. El sistema rechaza correcciones que produzcan una secuencia imposible, como un regreso de almuerzo sin inicio. Al recalcular, las incidencias que dejen de aplicar se resuelven solas y las jornadas incompletas que queden completas se cierran.

### Eliminar una jornada (solo Superadministrador)

Para registros de **prueba** o creados por error, el Superadministrador puede eliminar una jornada completa: ábrela → **Eliminar jornada** → escribe el **motivo** (mínimo 10 caracteres) y la palabra **ELIMINAR** para confirmar. Se borran sus movimientos, almuerzos, salidas e incidencias, y en **Auditoría** queda la acción *Jornada eliminada* con una copia íntegra de todo lo borrado, el usuario, la fecha y el motivo. Para errores en jornadas reales, usa la **corrección** (que conserva el original), no la eliminación. Este permiso no puede otorgarse a otros roles.

## 8. Incidencias

Tipos: tardanza, salida anticipada, almuerzo excedido, sin regreso de almuerzo, sin regreso de salida, jornada sin cerrar, ausencia, ubicación no verificada y salida no autorizada.
Estados: **Abierta → Justificada / Resuelta / Descartada** (con motivo). Se pueden reabrir y nunca se eliminan.
Las incidencias **no aplican sanciones ni descuentos automáticos**. Son información para la gestión.

## 9. Notificaciones y automatizaciones

**Notificaciones** permite configurar cada alerta: activa o no, canal (interna / correo), destinatarios (colaborador, supervisor, roles), umbral en minutos y hora del **resumen diario de Gerencia** (por defecto 6:00 p. m.).
El servicio de automatizaciones corre cada 5 minutos: alerta de almuerzo próximo a exceder o excedido, entrada pendiente, jornada sin cerrar, jornadas abiertas demasiado tiempo (pasan a *Incompleta*), ausencias del día anterior y resumen diario.
El correo solo funciona si TI configura SMTP. Si no, la pantalla lo indica y las alertas siguen llegando dentro de la aplicación.

## 10. Reportes

**Reportes:** asistencia general, asistencia individual, puntualidad, tardanzas, horas trabajadas, almuerzos, ausencias, horas extras, permisos e incidencias. Hay rangos rápidos (hoy, semana, mes, mes anterior) o fechas libres, con filtros por departamento, colaborador y modalidad. Exporta a **Excel, PDF o CSV**. Los supervisores solo obtienen datos de su equipo. Cada exportación queda registrada en Auditoría.

## 11. Auditoría

Bitácora de accesos (incluidos intentos fallidos y bloqueos), marcaciones, correcciones (antes/después), aprobaciones, autorizaciones, cambios de configuración y administrativos, y exportaciones. Filtra por fecha, acción o usuario, y abre cada registro para ver el detalle. Las contraseñas y tokens nunca se registran.

## 12. Buenas prácticas

- Revisa a diario **Incidencias abiertas** y **Solicitudes → Por aprobar**.
- Usa **excepciones de almuerzo** para autorizaciones previsibles y **Autorizar exceso** para las puntuales.
- Antes de cerrar la planilla, exporta el reporte de **Horas trabajadas** y verifica que no queden jornadas *Incompletas*.
- Desactiva (no elimines) a quienes dejan la empresa.
