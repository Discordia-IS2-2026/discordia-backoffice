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
