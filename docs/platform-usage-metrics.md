# Métricas globales de uso

Estado: panel, API de agregación y autorización staff implementados. Para probar
en Docker hay que reconstruir Gateway y servers, y aplicar la nueva migración de
servers.

## Contrato

`GET /staff/metrics?period=7d|30d|90d`

Respuesta `200`:

```json
{
  "period": "7d",
  "from": "2026-10-23T12:34:56.000Z",
  "to": "2026-10-30T12:34:56.000Z",
  "activeUsers": 125,
  "serversCreated": 8,
  "messagesSent": 915
}
```

- Los períodos son ventanas móviles de 7, 30 o 90 días en UTC, con intervalo
  semiabierto `[from, to)`.
- `activeUsers`: usuarios distintos que enviaron al menos un mensaje en algún
  servidor durante el período. Un autor activo en varios servidores cuenta una
  sola vez; los mensajes directos no se incluyen. Esta definición sigue la de
  miembros activos de las métricas de servidor.
- `serversCreated`: servidores creados durante el período, no el total actual.
- `messagesSent`: suma de mensajes enviados a canales de todos los servidores
  durante el período; los mensajes directos no se incluyen.
- El endpoint debe comprobar el JWT y el rol global `staff` en el backend,
  devolver `403` a usuarios sin ese rol y usar `Cache-Control: private, no-store`.
  La protección de la ruta en el backoffice no sustituye esa autorización.

El historial `ServerCreation` conserva los servidores creados aunque luego se
eliminen. La migración recupera los servidores todavía existentes; los que se
eliminaron antes de instalar el historial no pueden reconstruirse.
