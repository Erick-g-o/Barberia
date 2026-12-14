# ARCHITECTURE.md — Fase 1: Arquitectura del sistema de barbería

> Documento de diseño. No contiene código de implementación. Pendiente de aprobación antes de la Fase 2.

## 1. Arquitectura general

```mermaid
flowchart LR
  QR[Código QR] --> PUB[Angular: Reserva pública]
  ADM[Angular: Panel Admin/Barbero] --> API
  PUB --> API[NestJS API REST /api/v1]
  API --> PRISMA[Prisma ORM]
  PRISMA --> PG[(PostgreSQL)]
  API --> JOBS[Scheduler @nestjs/schedule]
  JOBS --> WA[WhatsApp Cloud API Meta]
  API --> AUD[Auditoría append-only]
```

- **Monorepo** con dos aplicaciones (`frontend`, `backend`), un único PostgreSQL.
- **Backend**: NestJS modular (Auth, Users, Barbers, Clients, Appointments, Services, Availability, Notifications, Audit) + módulo `Settings` (horario general) y `Common` (guards, filtros, decoradores).
- **Frontend**: Angular (standalone components, lazy loading por feature), Tailwind CSS, formularios reactivos, interceptor JWT, guards por rol. Todo en español.
- **Zona horaria**: `America/Bogota` fija (UTC-5, sin DST). Se guardan fechas en UTC (`timestamptz`) y se calculan los días en hora local.
- **Seguridad transversal**: Argon2id para contraseñas, `class-validator` en DTOs (whitelist + forbidNonWhitelisted), Helmet, CORS restringido, `@nestjs/throttler` (límite estricto en endpoints públicos), variables de entorno validadas al arrancar, JWT de acceso corto (15 min) + refresh token rotativo (httpOnly cookie, hash en BD).
- **Extensibilidad futura** (sin implementarla): `Service` con campo `category`, módulos independientes, `Appointment` ligado a `AppointmentItem` solo cuando se necesite; inventario/ventas serán módulos nuevos sin tocar reservas.

## 2. Estructura de carpetas

```
barberia/
├─ README.md · PROJECT_STATUS.md · ARCHITECTURE.md · DATABASE.md
├─ API_DOCUMENTATION.md · AI_TASKS.md · docker-compose.yml · .env.example
├─ backend/
│  ├─ prisma/ (schema.prisma, migrations/, seed.ts)
│  ├─ src/
│  │  ├─ main.ts · app.module.ts
│  │  ├─ common/ (guards, decorators, filters, interceptors, pipes, utils/time)
│  │  ├─ config/ (validación de env)
│  │  ├─ prisma/ (PrismaService)
│  │  └─ modules/
│  │     ├─ auth/  users/  barbers/  clients/  services/
│  │     ├─ availability/  appointments/  notifications/  audit/  settings/
│  └─ test/ (unit + e2e + concurrencia)
└─ frontend/
   └─ src/app/
      ├─ core/ (api, interceptors, guards, auth.service)
      ├─ shared/ (componentes reutilizables, pipes, calendario, tabla)
      ├─ layouts/ (public, shell con navegación lateral)
      └─ features/
         ├─ auth/  dashboard/  appointments/  barbers/  clients/
         ├─ services/  availability/  notifications/  audit/  public-booking/
```

## 3. Diagrama entidad-relación

```mermaid
erDiagram
  USER ||--o| BARBER : "perfil"
  BARBER ||--o{ WORKING_SCHEDULE : tiene
  BARBER ||--o{ TIME_BLOCK : registra
  BARBER ||--o{ APPOINTMENT : atiende
  CLIENT ||--o{ APPOINTMENT : reserva
  SERVICE ||--o{ APPOINTMENT : "se presta en"
  APPOINTMENT ||--o{ NOTIFICATION : genera
  USER ||--o{ AUDIT_LOG : "responsable"
  USER ||--o{ REFRESH_TOKEN : sesiones
  SHOP_SETTINGS ||--o{ SHOP_SETTINGS : "singleton"
```

## 4. Modelo de base de datos

Todos los IDs `uuid`. Todas las tablas con `createdAt`, `updatedAt`.

| Tabla | Campos clave | Notas |
|---|---|---|
| **User** | email (único), passwordHash, role (`ADMIN`/`BARBER`), isActive, lastLoginAt | Solo personal; los clientes no tienen cuenta |
| **Barber** | userId (único, FK), displayName, phone, photoUrl, isActive | 1:1 con User |
| **Client** | firstName, lastName, phone, email, dataConsentAt, dataConsentVersion | Único por (phone) + email opcional de contacto; consentimiento Ley 1581 obligatorio |
| **Service** | name, durationMinutes, price (opcional), category, isActive | Duración editable por admin |
| **ShopSettings** | openTime (08:00), closeTime (19:00), slotStepMinutes (30), timezone, minAdvanceMinutes, maxAdvanceDays | Fila única; límite superior del horario |
| **WorkingSchedule** | barberId, weekday (0-6), startTime, endTime, isWorking | Subconjunto del horario general; validado contra ShopSettings |
| **TimeBlock** | barberId, startsAt, endsAt, type (`BREAK`/`PERSONAL`/`DAY_OFF`/`VACATION`/`ABSENCE`), reason, recurrence (opcional) | Bloqueos y descansos |
| **Appointment** | clientId, barberId, serviceId, startsAt, endsAt, status, durationSnapshot, priceSnapshot, publicToken (hash), source (`PUBLIC`/`STAFF`), cancelReason | `endsAt` calculado en servidor con la duración del servicio al reservar |
| **Notification** | appointmentId, type, channel (`WHATSAPP`), scheduledFor, status (`PENDING`/`SENT`/`FAILED`/`CANCELLED`), attempts, lastError, providerMessageId, nextRetryAt | Cola + registro de envíos |
| **AuditLog** | actorUserId (nullable = público), action, entityType, entityId, clientId, barberId, reason, before (jsonb), after (jsonb), ip, createdAt | Append-only |
| **RefreshToken** | userId, tokenHash, expiresAt, revokedAt | Rotación |

**Estados de cita**: `CONFIRMED` → `COMPLETED` / `CANCELLED` / `NO_SHOW` (reprogramar = modificar `startsAt` manteniendo `CONFIRMED`, con auditoría).

**Restricciones de integridad en PostgreSQL**
- Extensión `btree_gist` y **constraint de exclusión** en `Appointment`: no puede haber dos citas activas (`status = CONFIRMED`) del mismo `barberId` con rangos `[startsAt, endsAt)` solapados.
- Mismo tipo de exclusión para `TimeBlock` por barbero (evita bloqueos duplicados).
- `CHECK (endsAt > startsAt)` y `CHECK` de que `durationMinutes > 0`.
- Triggers que bloquean `UPDATE`/`DELETE` sobre `AuditLog`; el rol de BD de la aplicación sin permisos de borrado sobre esa tabla.
- Índices: (barberId, startsAt), (clientId), (status, startsAt), (scheduledFor, status) en Notification.
- Prisma no soporta nativamente exclusion constraints: se agregan en una migración SQL manual (documentado).

## 5. Endpoints (prefijo `/api/v1`)

**Público (sin autenticación, con throttling)**
| Método | Ruta | Descripción |
|---|---|---|
| GET | /public/services | Servicios activos |
| GET | /public/barbers | Los barberos activos |
| GET | /public/availability?serviceId&date | Disponibilidad por barbero de ese día (slots libres + alternativas cercanas) |
| POST | /public/appointments | Crear cita (datos cliente + consentimiento + serviceId, barberId, startsAt) |
| GET | /public/appointments/:token | Ver confirmación |
| POST | /public/appointments/:token/cancel | Cancelación por el cliente (hasta N horas antes) |

**Auth**: POST /auth/login · POST /auth/refresh · POST /auth/logout · GET /auth/me · PATCH /auth/password

**Admin**
- /users (CRUD, activar/desactivar), /barbers (CRUD), /services (CRUD), /clients (listar, ver, editar, anonimizar), /settings (GET/PATCH horario general), /audit (GET con filtros: fecha, actor, barbero, cliente, acción), /notifications (listar, reintentar), /stats (resumen: citas, ocupación, cancelaciones).
- GET /appointments (todas, filtros), GET /barbers/:id/agenda.

**Barbero**
- GET /me/appointments · PATCH /me/appointments/:id (reprogramar) · POST /me/appointments/:id/cancel (motivo obligatorio)
- GET /me/agenda?from&to
- GET/PUT /me/schedule (jornada semanal dentro del horario general)
- GET/POST/DELETE /me/time-blocks (si afecta citas → 409 con la lista de conflictos; debe resolver antes)
- GET /me/clients/:id (datos mínimos de sus propios clientes)

**Staff (admin + barbero con alcance)**: POST /appointments (crear cita manual), PATCH /appointments/:id, POST /appointments/:id/cancel.

Formato de error uniforme `{statusCode, code, message, details}`; paginación `?page&pageSize`. La especificación detallada se mantiene en API_DOCUMENTATION.md (Fase 2 en adelante, con Swagger).

## 6. Matriz de permisos

| Recurso / acción | Público | Barbero | Admin |
|---|:-:|:-:|:-:|
| Ver servicios/barberos/disponibilidad | ✅ | ✅ | ✅ |
| Crear reserva pública | ✅ | – | – |
| Ver/cancelar su cita vía token | ✅ | – | – |
| Ver citas | – | Solo propias | Todas |
| Modificar/cancelar citas | – | Solo propias (+motivo) | Todas (+motivo) |
| Crear cita manual | – | Solo propia agenda | Cualquiera |
| Disponibilidad (bloqueos, descansos, jornada) | – | Solo propia, dentro del horario general | Todas |
| Ver clientes | – | Solo clientes con citas propias, datos mínimos | Todos |
| Editar/anonimizar clientes | – | – | ✅ |
| CRUD barberos/usuarios/servicios | – | – | ✅ |
| Horario general | – | – | ✅ |
| Auditoría | – | – (ni lectura ni escritura) | Lectura |
| Estadísticas / notificaciones | – | – | ✅ |

Implementación: `JwtAuthGuard` + `RolesGuard` + comprobación de propiedad en la capa de servicio (`barberId` del token, nunca del body). Los endpoints `/me/*` derivan el barbero del JWT para evitar IDOR.

## 7. Flujo de reservas

1. Cliente escanea QR → `/reservar` (QR apunta a la URL pública fija, generable por admin).
2. Paso 1: datos (nombre, apellido, teléfono, correo) + aceptación de política de datos (Ley 1581).
3. Paso 2: servicio. Paso 3: fecha.
4. Paso 4: se muestran los 5 barberos con su cantidad de horarios libres ese día.
5. Paso 5: el cliente escoge barbero (nunca automático) → ve slots libres.
6. Si no hay: se ofrecen otros días del mismo barbero y otros barberos en la misma franja (solo sugerencias).
7. Paso 6: confirma → `POST /public/appointments`.
8. Backend, en una transacción: valida datos, servicio activo, horario general, jornada del barbero, bloqueos, descansos, antelación mínima; inserta/actualiza el cliente; inserta la cita.
9. Si el rango choca → 409 `SLOT_TAKEN` + alternativas actualizadas.
10. Éxito: se genera `publicToken`, se registran notificaciones (confirmación, recordatorio 24 h y 1 h), se escribe auditoría, y se muestra la confirmación.

Cálculo de slots: rejilla de `slotStepMinutes` (30 min) entre jornada del barbero ∩ horario general; un slot es válido si `[inicio, inicio+duración)` no se cruza con citas activas ni bloqueos y termina antes del cierre.

## 8. Estrategia contra reservas simultáneas

Defensa en tres capas:
1. **Verdad final en PostgreSQL**: constraint de exclusión (`tstzrange` + `btree_gist`) por barbero sobre citas `CONFIRMED`. Es imposible insertar un solapamiento aunque falle la lógica de la aplicación; el error de violación (SQLSTATE 23P01) se traduce a 409.
2. **Transacción en backend**: `BEGIN` → `SELECT … FOR UPDATE` sobre la fila del barbero (serializa operaciones del mismo barbero: reservas, bloqueos y reprogramaciones) → validaciones de reglas (jornada, bloqueos) → `INSERT` → `COMMIT`. Nivel `READ COMMITTED` + el bloqueo es suficiente; se reintenta ante deadlock/serialización.
3. **Bloqueos vs citas**: crear un `TimeBlock` toma el mismo lock del barbero y rechaza si hay citas activas en el rango (409 con lista), evitando la carrera cita↔bloqueo.

Pruebas obligatorias (Fase 6): N peticiones paralelas al mismo slot → exactamente 1 éxito; carrera cita↔bloqueo; carrera reprogramación↔reserva. Revisión por Claude Opus (HIGH) se reserva para este punto.

Adicional: rate limiting por IP/teléfono en reserva pública, límite de citas futuras activas por teléfono (anti-abuso/ocupación maliciosa), y token público no adivinable (128 bits, guardado hasheado).

## 9. Gestión individual de disponibilidad

- **Jornada semanal** (`WorkingSchedule`): cada barbero define sus días/horas, validado como subconjunto de 8:00–19:00 (nunca amplía).
- **`TimeBlock`**: descansos (p. ej. almuerzo, recurrente), pausas personales, días no disponibles, vacaciones/ausencias.
- **Resolución de conflictos**: si el bloqueo toca citas existentes, la API responde 409 con la lista; el barbero debe primero cancelar/reprogramar cada cita (motivo obligatorio → auditoría y notificación al cliente). Se puede reenviar la creación del bloqueo con `resolvedAppointmentIds` verificado en servidor.
- Cálculo de disponibilidad: `jornada ∩ horario general − bloqueos − citas activas`.
- El admin puede ver las 5 agendas (vista de calendario multi-columna) y actuar con las mismas reglas + motivo.
- Aislamiento: `barberId` siempre desde el JWT en `/me/*`.

## 10. Notificaciones WhatsApp (diseño)

- Tabla `Notification` como cola. `@nestjs/schedule` ejecuta cada minuto: toma `PENDING` con `scheduledFor <= now` usando `FOR UPDATE SKIP LOCKED` (seguro con varias instancias).
- Tipos: confirmación, recordatorio 24 h, recordatorio 1 h, modificación, cancelación. Al reprogramar/cancelar se cancelan los recordatorios pendientes y se recalculan.
- Reintentos: backoff exponencial, máx. 5 intentos, luego `FAILED` visible para el admin.
- Adaptador `WhatsAppProvider` (interfaz) con implementación Meta Cloud API y una implementación "deshabilitada/log" cuando no hay credenciales. **Credenciales pendientes**: `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, plantillas aprobadas por Meta (confirmación, recordatorios, modificación, cancelación). Se documentará en README; no se inventan.

## 11. Protección de datos (Ley 1581 de 2012)

Consentimiento explícito y versionado en la reserva, finalidad declarada, minimización (el barbero ve solo datos necesarios), cifrado en tránsito, anonimización/eliminación a solicitud del titular (admin), logs sin datos personales innecesarios, política de retención documentada.

## 12. Plan de desarrollo

| Fase | Entregable principal | Responsable |
|---|---|---|
| 1 | Este documento (aprobación pendiente) | Sonnet (MEDIUM) |
| 2 | Monorepo, Nest+Angular, Prisma, Docker Postgres, .env | Sonnet |
| 3 | Backend completo + migración SQL de exclusión + seeds | Sonnet; Opus solo para revisión de concurrencia/seguridad |
| 4 | Frontend (público, panel barbero, admin) sobre contrato API | Gemini Carbon |
| 5 | Integración, QR, WhatsApp | Sonnet |
| 6 | Pruebas (unitarias, e2e, concurrencia) | Sonnet; Opus si hay hallazgos críticos |
| 7 | Producción: docs, backups, despliegue | Sonnet |

## 13. Decisiones abiertas para tu aprobación

1. **Paso de la rejilla de horarios**: propongo 30 min (8:00, 8:30 …); la cita de 90 min bloquea 3 slots. ¿Te parece bien?
2. **Cliente único por teléfono**: reutilizar el mismo registro si el teléfono coincide. ¿De acuerdo?
3. **Cancelación por el cliente** con enlace seguro hasta X horas antes (propongo 2 h). ¿Lo quieres?
4. **Estilo visual**: propongo Tailwind (negro carbón + dorado/cobre + marfil). ¿Prefieres Angular Material?
5. **Despliegue objetivo** (VPS, Docker, nube): lo definimos en Fase 7.
