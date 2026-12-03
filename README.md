# discordia-backoffice

## Validaciones y CI

Se utiliza Node.js 24, declarado en `.node-version`, siguiendo la línea de Node
de Web. No había una versión de Node ni un workflow de CI declarados previamente.
Si usás nvm: `nvm install "$(cat .node-version)"` y
`nvm use "$(cat .node-version)"`. Las dependencias se fijan en
`package-lock.json` (lockfile v3); no se necesita instalar herramientas globales.

Desde la raíz de este repositorio, ejecutar en este orden:

```bash
npm ci
npm run lint
npm run typecheck
npm test
npm run build
```

- Lint usa ESLint y su configuración existente `.eslintrc.cjs`.
- TypeScript verifica sin emitir archivos el alcance definido en `tsconfig.json`,
  incluyendo los tests de `src`. El build también verifica TypeScript antes de Vite.
- `npm test` ejecuta `vitest run`, sin modo interactivo, con jsdom. Las APIs se
  simulan en las pruebas: no requieren servicios desplegados, bases reales,
  credenciales ni variables de producción.
- El build genera `dist/`, ignorado por Git. No publica ni despliega la aplicación.
- `npm run test:coverage` está disponible como comprobación adicional local;
  no hay un umbral de cobertura configurado y no forma parte del check obligatorio.
- No hay formateador ni script de comprobación de formato configurados. Por eso
  CI no incluye una comprobación de formato. Como mejora separada se
  puede acordar incorporar Prettier, su configuración y `format:check`, revisando
  antes los cambios de formato que produciría sobre el código existente.

`.github/workflows/ci.yml` sigue las convenciones del workflow de Web:
checkout/setup-node v4, versión desde archivo, caché de npm y `npm ci`.
Se ejecuta en cada push y pull request, con permiso de lectura de contenido,
sin credenciales Git persistentes, timeout de 15 minutos y cancelación de
ejecuciones obsoletas para la misma referencia. No usa secretos ni servicios
externos de Discordia; solo necesita descargar dependencias y acciones públicas.
Todos los pasos son obligatorios: un fallo impide que el job pase.

### Protección de ramas (configuración manual)

Después de subir el workflow y obtener su primera ejecución, en las reglas de
`main` y `dev` seleccionar el status check **Backoffice checks** del workflow
**CI** como obligatorio antes del merge y exigir pull request. Si la política
del equipo lo requiere, exigir también que la rama esté actualizada con su base.
No se modifican reglas remotas desde este repositorio. El check aparecerá en
GitHub después de ejecutar el workflow por primera vez.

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
