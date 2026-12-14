# API_DOCUMENTATION.md — Contratos de API REST (`/api/v1`)

Todos los endpoints utilizan JSON (`Content-Type: application/json`), salvo cuando se indica respuesta `204 No Content`.
Los errores devuelven siempre la estructura uniforme:

```json
{
  "statusCode": 409,
  "code": "SLOT_TAKEN",
  "message": "El horario ya fue reservado por otra persona",
  "details": []
}
```

## Autenticación y seguridad

- **Access Token**: JWT (`HS256`, duración por defecto `15m`) enviado en cabecera `Authorization: Bearer <accessToken>`.
- **Refresh Token**: Cookie `httpOnly` llamada `refresh_token` (`SameSite=Strict`, ruta `/api/v1/auth`). Se rota en cada uso; reutilizar un token revocado invalida todas las sesiones activas del usuario.
- **Rate Limiting**: Global `100 req/min` por IP; `POST /auth/login` limitado a `5 req/min`; reservas públicas `10 req/min`.

---

## 1. Salud

| Método | Ruta | Acceso | Respuesta |
|---|---|---|---|
| `GET` | `/api/v1/health` | Público | `{ "status": "ok" }` |

---

## 2. Público (Reserva por QR sin cuenta)

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/api/v1/public/settings` | Horario general del local (`openTime`, `closeTime`, `slotStepMinutes`, `maxAdvanceDays`, `timezone`) |
| `GET` | `/api/v1/public/services` | Lista de servicios activos (`id`, `name`, `durationMinutes`, `price`) |
| `GET` | `/api/v1/public/barbers` | Lista de barberos activos (`id`, `displayName`, `photoUrl`) |
| `GET` | `/api/v1/public/availability?serviceId=<uuid>&date=YYYY-MM-DD` | Horarios libres de cada barbero para esa fecha y servicio + `nextAvailableDate` si no hay cupos ese día |
| `POST` | `/api/v1/public/appointments` | Crea reserva pública |
| `GET` | `/api/v1/public/appointments/:token` | Consulta estado y detalle público de la cita mediante su token de 43 caracteres |
| `POST` | `/api/v1/public/appointments/:token/cancel` | Cancela la cita por parte del cliente (permitido hasta `clientCancelHours` antes) |

### Cuerpo de `POST /api/v1/public/appointments`
```json
{
  "client": {
    "firstName": "Carlos",
    "lastName": "Pérez",
    "phone": "3001234567",
    "email": "carlos@correo.com"
  },
  "acceptDataPolicy": true,
  "serviceId": "uuid-servicio",
  "barberId": "uuid-barbero",
  "startsAt": "2026-12-20T14:00:00.000Z"
}
```
Respuesta `201`:
```json
{
  "token": "43-caracteres-base64url",
  "confirmationUrl": "http://localhost:4200/cita/...",
  "appointment": {
    "status": "CONFIRMED",
    "startsAt": "2026-12-20T14:00:00.000Z",
    "endsAt": "2026-12-20T15:00:00.000Z",
    "service": "Corte de cabello",
    "barber": "Barbero 1"
  }
}
```

---

## 3. Autenticación (`/api/v1/auth`)

| Método | Ruta | Acceso | Cuerpo / Notas |
|---|---|---|---|
| `POST` | `/api/v1/auth/login` | Público | `{ "email": "...", "password": "..." }` -> devuelve `{ accessToken, user }` y cookie `refresh_token` |
| `POST` | `/api/v1/auth/refresh` | Público (cookie) | Rota la cookie `refresh_token` y devuelve `{ accessToken, user }` |
| `POST` | `/api/v1/auth/logout` | Público (cookie) | Revoca el refresh token y limpia la cookie (`204`) |
| `GET` | `/api/v1/auth/me` | Autenticado | Devuelve `{ id, email, role, barberId, displayName }` |
| `PATCH` | `/api/v1/auth/password` | Autenticado | `{ "currentPassword": "...", "newPassword": "..." }` (`204`, cierra sesiones activas) |

---

## 4. Citas internas (`/api/v1/appointments`)

El `ADMIN` opera sobre cualquier cita; el `BARBER` solo ve y opera sobre sus propias citas.

| Método | Ruta | Roles | Cuerpo / Query |
|---|---|---|---|
| `GET` | `/api/v1/appointments` | `ADMIN`, `BARBER` | `?from=YYYY-MM-DD&to=YYYY-MM-DD&barberId=<uuid>&clientId=<uuid>&status=CONFIRMED&page=1&pageSize=50` |
| `GET` | `/api/v1/appointments/:id` | `ADMIN`, `BARBER` | Detalle de la cita |
| `POST` | `/api/v1/appointments` | `ADMIN`, `BARBER` | `{ client, acceptDataPolicy: true, serviceId, barberId?, startsAt }` |
| `PATCH` | `/api/v1/appointments/:id` | `ADMIN`, `BARBER` | Reprogramar: `{ startsAt, barberId?, reason }` (`barberId` a otro barbero solo `ADMIN`) |
| `POST` | `/api/v1/appointments/:id/cancel` | `ADMIN`, `BARBER` | `{ "reason": "Motivo obligatorio" }` |
| `POST` | `/api/v1/appointments/:id/status` | `ADMIN`, `BARBER` | `{ "status": "COMPLETED" \| "NO_SHOW", "reason"?: "..." }` |

---

## 5. Disponibilidad y agendas

### Rutas propias del barbero (`BARBER` — el barbero se toma del JWT)
| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/api/v1/me/schedule` | Jornada semanal (7 días, descansos recurrentes `breakStart`/`breakEnd`) |
| `PUT` | `/api/v1/me/schedule` | `{ days: [{ weekday, isWorking, startTime, endTime, breakStart?, breakEnd? }], reason? }`. Rechaza con `409 SCHEDULE_CONFLICT` si afecta citas futuras |
| `GET` | `/api/v1/me/time-blocks` | Lista bloqueos vigentes/futuros |
| `POST` | `/api/v1/me/time-blocks` | `{ type: "BREAK"\|"PERSONAL"\|"DAY_OFF"\|"VACATION"\|"ABSENCE", startsAt, endsAt, reason }`. Rechaza con `409 BLOCK_CONFLICT` y lista las citas en conflicto |
| `DELETE` | `/api/v1/me/time-blocks/:id` | Elimina un bloqueo propio (`204`) |
| `GET` | `/api/v1/me/agenda?from=YYYY-MM-DD&to=YYYY-MM-DD` | Citas activas/completadas, bloqueos y jornada en el rango (máx. 62 días) |

### Rutas administrativas sobre cualquier barbero (`ADMIN`)
Equivalentes exactos bajo `/api/v1/barbers/:barberId/schedule`, `/api/v1/barbers/:barberId/time-blocks`, `/api/v1/barbers/:barberId/time-blocks/:id` y `/api/v1/barbers/:barberId/agenda`.

---

## 6. Administración (`ADMIN`) y Clientes

| Módulo | Método y ruta | Roles | Notas |
|---|---|---|---|
| **Barberos** | `GET /api/v1/barbers` · `GET /api/v1/barbers/:id` · `POST /api/v1/barbers` · `PATCH /api/v1/barbers/:id` | `ADMIN` | Desactivar exige `reason` y que no tenga citas futuras confirmadas |
| **Servicios** | `GET /api/v1/services` · `POST /api/v1/services` · `PATCH /api/v1/services/:id` | `ADMIN` | Duración entre 15 y 480 min; las citas existentes conservan su `durationSnapshot` |
| **Clientes** | `GET /api/v1/clients?search=&page=&pageSize=` · `GET /api/v1/clients/:id` · `PATCH /api/v1/clients/:id` · `POST /api/v1/clients/:id/anonymize` | `ADMIN` | Anonimización según Ley 1581 (requiere `reason` y sin citas futuras) |
| **Clientes (barbero)** | `GET /api/v1/me/clients/:id` | `BARBER` | Solo clientes con citas de ese barbero; devuelve únicamente `id`, `firstName`, `lastName`, `phone` |
| **Usuarios** | `GET /api/v1/users` · `POST /api/v1/users` · `PATCH /api/v1/users/:id/active` · `POST /api/v1/users/:id/reset-password` | `ADMIN` | Impide auto-desactivación |
| **Configuración** | `GET /api/v1/settings` · `PATCH /api/v1/settings` | `ADMIN` | Actualización exige `reason` |
| **Notificaciones WhatsApp** | `GET /api/v1/notifications/status` · `GET /api/v1/notifications?status=&type=&page=&pageSize=` · `POST /api/v1/notifications/:id/retry` | `ADMIN` | Monitoreo de canal Meta Cloud API, cola con `FOR UPDATE SKIP LOCKED`, backoff exponencial (máx. 5 intentos) y reintento manual |
| **Estadísticas** | `GET /api/v1/stats?from=YYYY-MM-DD&to=YYYY-MM-DD` | `ADMIN` | Totales por estado, horas reservadas, desempeño por barbero y servicios más solicitados |
| **Auditoría** | `GET /api/v1/audit` | `ADMIN` | Filtros: `actorUserId`, `barberId`, `clientId`, `action`, `entityType`, `from`, `to`, `page`, `pageSize` |
