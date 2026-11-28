# discordia-backoffice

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
