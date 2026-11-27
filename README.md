# discordia-backoffice

## Actualización manual del panel

Inicio, usuarios, servidores, historial de suspensiones, expedientes, incidentes
y métricas tienen un botón **Actualizar ahora** para consultar los últimos cambios
sin recargar la página. No hay polling ni consultas disparadas al volver a la
pestaña, recuperar la conexión o recibir cambios desde otras pestañas.

Cada pantalla tiene un indicador de actualización y la hora de la última consulta
exitosa. Las consultas no se superponen y se cancelan al salir o cambiar filtros.
Una falla temporal conserva lo que ya estaba visible y permite volver a intentar
con el botón.

Los listados vuelven a consultar todas las páginas cargadas, respetan sus filtros
y conservan el texto de búsqueda pendiente. Los formularios de incidentes conservan
sus borradores. Las consultas de usuarios/servidores se pausan mientras está abierta
una acción de moderación. Cerrarla no inicia otra consulta. La renovación
de sesión se comparte entre consultas y se coordina entre pestañas cuando el
navegador admite Web Locks.

## Expediente de usuario (CA 1)

En **Usuarios**, seleccionar el nombre abre `/staff/users/:userId/dossier`.
Muestra cuenta y registro, membresías actuales (incluidos servidores suspendidos),
actividad reciente, reportes recibidos de usuario o de mensajes y medidas de
moderación de plataforma y servidores. Solo está disponible para staff.

El cliente consulta `/admin/users/:userId/dossier` (users) y
`/staff/users/:userId/dossier` (servers), a través del gateway. Si falla servers,
muestra la cuenta y un aviso de expediente incompleto, con reintento.

Actividad reciente significa los últimos 20 eventos de sesiones emitidas o renovadas
e ingresos a servidores; no representa presencia ni un historial de mensajes.
La sesión se informa sin tokens ni hashes. Reportes y medidas se muestran completos,
del más reciente al más antiguo. Una resolución de reporte no se presenta como sanción.

Antes de desplegar, aplicar las migraciones de users y servers. La migración de users
recupera suspensiones aún registradas; la de servers recupera baneos y aislamientos
todavía guardados. Las acciones anteriores ya borradas no pueden reconstruirse.
Las nuevas medidas se conservan aunque luego se levanten.

Responsables, reportantes y revisores se muestran por nombre de usuario mediante
`GET /admin/users/names` (solo staff, hasta 100 IDs por consulta, incluye cuentas
suspendidas). Las cuentas eliminadas se muestran como “Usuario no disponible”.
El expediente reutiliza las tablas, estados y encabezados del resto del panel.

Validación: `npm test` y `npm run build`.

## Expediente de servidor (CA2)

Seleccionar el nombre en **Servidores** abre `/staff/servers/:serverId/dossier`.
Muestra fecha de creación, miembros actuales, propietario, estado, actividad de
mensajería de los últimos 7 días, reportes de usuarios y mensajes dentro del
servidor y las acciones de moderación. Las suspensiones y reactivaciones de
plataforma se distinguen de las medidas aplicadas sobre miembros; los responsables
se identifican por nombre de usuario, igual que en CA1.

Consulta `/staff/servers/:serverId/dossier` y
`/staff/servers/:serverId/activity-metrics?period=7d` por gateway. Ambos exigen JWT
de staff y permiten investigar servidores suspendidos sin pertenecer a ellos.
La actividad agrupa mensajes y participantes por día UTC, incluidos hilos y el
archivo de actividad conservado; no muestra textos de mensajes no reportados.
Si falla messaging, el resto del expediente sigue disponible con aviso y reintento.
La actualización es manual y conserva los datos visibles mientras consulta.

Aplicar la migración `20261128000000_server_dossier_index` de servers antes del
despliegue. Los servidores eliminados responden 404; la conservación del historial
anterior mantiene los límites de CA1. Las rutas de ambos expedientes están dentro
de `StaffProtectedRoute` (CA3), con autorización adicional en gateway y servicios.

## Ajustes administrativos de puntos

En **Usuarios → Ajustar puntos**, el staff puede consultar el saldo y los movimientos
de un usuario y agregar o quitar puntos. Se admite operar sobre otros staff y
usuarios suspendidos; el botón propio está deshabilitado. Billing vuelve a validar
identidad, autorización, destinatario, límites y fondos en cada operación.

La cantidad es un entero distinto de cero entre -50.000 y 50.000; el motivo es
obligatorio (hasta 500 caracteres). Antes de enviar se muestran usuario, operación,
cantidad y motivo para confirmación explícita. No hay cálculos financieros locales.

Se usa el cliente autenticado existente y `VITE_GATEWAY_URL`, sin secretos internos:

- `GET /billing/staff/users/:userId/wallet`
- `GET /billing/staff/users/:userId/wallet/movements?limit=50&cursor=...`
- `POST /billing/staff/users/:userId/point-adjustments`

Cada operación confirmada por el administrador genera una `Idempotency-Key` UUID.
Antes del POST se guarda la clave con sus parámetros en `sessionStorage`, aislada
por administrador y destinatario. Los reintentos conservan la misma clave y body,
incluso después de recargar o cerrar/reabrir el diálogo en la misma pestaña. No
cerrar la pestaña ni borrar su almacenamiento mientras haya un resultado incierto:
la conservación no es un registro permanente ni se comparte entre pestañas.

Un timeout, una desconexión o un error transitorio no implica éxito ni fracaso:
el formulario queda bloqueado para preservar la operación y permite **Reintentar
misma operación**. **Actualizar saldo e historial** solo consulta datos; no demuestra
por sí solo que ese ajuste se haya realizado. Un rechazo definitivo, como fondos
insuficientes, cierra el intento; volver a revisar y confirmar genera una clave nueva.
Los 429 respetan `Retry-After`, sin reintentos automáticos del POST por la interfaz
(el cliente existente conserva su recuperación de sesión con la misma solicitud).

Después de un éxito o replay se consultan saldo e historial nuevamente: el
`balanceAfter` de un movimiento es histórico y nunca reemplaza al saldo actual.
Si falla la consulta posterior, el ajuste sigue confirmado y se informa que los
datos no pudieron actualizarse.

### Verificación local

1. Configurar `VITE_GATEWAY_URL` y levantar Gateway, Users y Billing con la
   integración staff habilitada; autenticar una cuenta staff activa.
2. Abrir Usuarios y seleccionar **Ajustar puntos** en otra cuenta.
3. Consultar/paginar movimientos y revisar un ajuste. Volver a editar o cerrar
   antes de confirmar no envía un POST.
4. Solo en un entorno autorizado para pruebas administrativas, confirmar y comprobar
   la nueva consulta del saldo. Ante pérdida de respuesta, reintentar la misma operación.

Las pruebas automatizadas usan mocks HTTP y no realizan ajustes reales:
`npm ci`, `npm test`, `npm run lint`, `npm run build` (incluye TypeScript).
