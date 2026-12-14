# DATABASE.md

PostgreSQL 16 + Prisma 6. Fuente de verdad: `backend/prisma/schema.prisma` y `backend/prisma/migrations/`.
Modelo conceptual y diagrama ER: ver [ARCHITECTURE.md](ARCHITECTURE.md) secciones 3 y 4.

## Bases de datos locales
- `barberia`: base de desarrollo.
- `barberia_test`: base aislada para las pruebas e2e (`test/setup-env.ts` redirige automáticamente la conexión para no tocar datos de desarrollo).

## Tablas
`User`, `RefreshToken`, `Barber`, `Client`, `Service`, `ShopSettings` (fila única), `WorkingSchedule` (incluye descansos recurrentes `breakStart` y `breakEnd`), `TimeBlock`, `Appointment`, `Notification`, `AuditLog`.

## Migraciones aplicadas
1. `20261214135254_init`: esquema inicial + protecciones SQL manuales.
2. `working_schedule_break`: columnas `breakStart` y `breakEnd` en `WorkingSchedule` para descansos diarios recurrentes (ej. almuerzo).

## Protecciones a nivel de base de datos (SQL manual)
| Protección | Efecto |
|---|---|
| `appointment_no_overlap` (EXCLUDE gist) | Un barbero no puede tener dos citas `CONFIRMED` con rangos solapados |
| `timeblock_no_overlap` (EXCLUDE gist) | Un barbero no puede tener bloqueos solapados |
| CHECK de rangos y duraciones | `endsAt > startsAt`, duración > 0 (servicio ≤ 480 min), weekday 0-6 |
| `shopsettings_singleton` | Solo existe la fila `id = 1` |
| Triggers en `AuditLog` | Prohíben UPDATE, DELETE y TRUNCATE (`AuditLog es de solo inserción`) |

## Estrategia transaccional en reservas y disponibilidad
Toda creación/reprogramación de cita y creación de bloqueo toma `SELECT id, "isActive" FROM "Barber" WHERE id = $1 FOR UPDATE` dentro de la transacción interactiva antes de evaluar reglas e insertar, eliminando condiciones de carrera cita↔cita y cita↔bloqueo, con `appointment_no_overlap` como garantía final en PostgreSQL.

## Producción: endurecimiento de rol y copias de seguridad
- **Privilegios mínimos**: [scripts/db-hardening.sql](scripts/db-hardening.sql) crea el rol `barberia_app` sin permisos DDL y revoca explícitamente `UPDATE`, `DELETE` y `TRUNCATE` sobre `"AuditLog"` como segunda capa junto a los triggers.
- **Respaldos verificados**: [scripts/backup-db.ps1](scripts/backup-db.ps1), [scripts/restore-db.ps1](scripts/restore-db.ps1) y [scripts/backup-db.sh](scripts/backup-db.sh) generan volcados comprimidos (`pg_dump -Fc`) acompañados de suma `SHA-256` y rotación automática a 30 días.
