# Sistema Profesional de Gestión y Reservas para Barbería

Aplicación web Full Stack lista para operación real en una barbería con 5 barberos: reservas públicas por código QR sin crear cuenta, control transaccional contra reservas simultáneas, gestión individual de disponibilidad y descansos, panel administrativo con vista simultánea de las 5 agendas, historial de auditoría inmutable y cola de notificaciones para WhatsApp Business Cloud API (Meta).

Documentación técnica del proyecto:
- [ARCHITECTURE.md](ARCHITECTURE.md) — Decisiones de arquitectura, ER, concurrencia y matriz de permisos.
- [DATABASE.md](DATABASE.md) — Esquema PostgreSQL 16 + Prisma 6, restricciones `EXCLUDE USING gist`, triggers inmutables y endurecimiento SQL.
- [API_DOCUMENTATION.md](API_DOCUMENTATION.md) — Contratos completos de la API REST (`/api/v1`).
- [PROJECT_STATUS.md](PROJECT_STATUS.md) — Registro consolidado de las 7 fases, decisiones y pruebas ejecutadas.
- [AI_TASKS.md](AI_TASKS.md) — Distribución de tareas y registro técnico (`D1–D11`).

---

## 1. Tecnologías utilizadas

- **Frontend**: Angular 22 (standalone components + Signals + lazy loading), TypeScript, Tailwind CSS 4, diálogos nativos `<dialog>` accesibles y generación local de códigos QR (`qrcode`).
- **Backend**: Node.js 22+, NestJS, TypeScript, validación estricta (`class-validator`), `Helmet`, `@nestjs/throttler`, `@nestjs/schedule`, JWT (`HS256`) + cookies `httpOnly` rotativas y `Argon2id`.
- **Base de datos**: PostgreSQL 16 + Prisma ORM 6 (`btree_gist` para exclusión de rangos horarios y triggers de inmutabilidad en `AuditLog`).

---

## 2. Instalación y puesta en marcha (Desarrollo local)

### Requisitos previos
- Node.js `>= 20` y `npm`
- Docker Desktop o Docker Engine

### Pasos
```powershell
# 1. Configurar variables de entorno (genere secretos aleatorios >= 32 caracteres y distintos entre sí)
Copy-Item .env.example .env
Copy-Item .env backend\.env

# 2. Levantar PostgreSQL 16 local (escucha únicamente en 127.0.0.1:5432)
docker compose up -d

# 3. Instalar, migrar, poblar datos iniciales e iniciar el backend
cd backend
npm install
npx prisma migrate deploy
npm run db:seed            # Crea horario 08:00-19:00, 2 servicios iniciales, primer admin y los 5 barberos
npm run start:dev          # API en http://localhost:3000/api/v1/health

# 4. Iniciar el frontend en otra terminal (proxy /api -> localhost:3000 incluido)
cd ..\frontend
npm install
npm start                  # App en http://localhost:4200
```

Rutas principales en el navegador:
- **Página pública de reservas (destino del QR)**: `http://localhost:4200/reservar`
- **Comprobante y cancelación del cliente**: `http://localhost:4200/cita/<token>`
- **Acceso para barberos y administración**: `http://localhost:4200/login`
- **Descarga del código QR imprimible**: Panel Admin → `Configuración y QR` (`/panel/configuracion`)

---

## 3. Ejecución de pruebas automatizadas

```powershell
# Pruebas unitarias del backend (19 pruebas)
cd backend
npm test

# Pruebas de integración y concurrencia contra PostgreSQL real `barberia_test` (32 pruebas)
npm run test:e2e

# Pruebas unitarias y de integración HTTP del frontend Angular (8 pruebas)
cd ..\frontend
npx ng test --watch=false
```
> Las pruebas e2e del backend utilizan automáticamente la base aislada `barberia_test` (`backend/test/setup-env.ts`) para no alterar jamás los datos de `barberia`.

---

## 4. Despliegue en Producción (Docker Multi-Stage)

El repositorio incluye contenedores multi-stage con usuarios **no-root** ([backend/Dockerfile](backend/Dockerfile), [frontend/Dockerfile](frontend/Dockerfile), [frontend/nginx.conf](frontend/nginx.conf)) y orquestación en [docker-compose.prod.yml](docker-compose.prod.yml).

1. Cree un archivo `.env.prod` fuera de control de versiones basado en `.env.example`:
   - `NODE_ENV=production`
   - `PUBLIC_BASE_URL=https://reservas.subarberia.co` (obligatorio usar **HTTPS** en producción)
   - `POSTGRES_PASSWORD`, `JWT_ACCESS_SECRET` y `JWT_REFRESH_SECRET` generados criptográficamente (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`).
2. Construya y levante los servicios:
   ```bash
   docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
   ```
   - `db` (PostgreSQL 16) permanece aislado en la red interna `internal` **sin exponer el puerto 5432 a Internet**.
   - `api` aplica automáticamente `prisma migrate deploy` al iniciar y corre como usuario `node`.
   - `web` (Nginx unprivileged) sirve Angular y actúa como proxy inverso de `/api/` en `127.0.0.1:8080`, listo para colocar delante su terminador TLS (Caddy, Nginx con Let's Encrypt o Cloudflare Tunnel).
3. Ejecute una sola vez el seed inicial (si la base está vacía) y opcionalmente el endurecimiento de rol SQL ([scripts/db-hardening.sql](scripts/db-hardening.sql)).

---

## 5. Copias de seguridad y restauración

Scripts incluidos en `scripts/` (formato binario comprimido `pg_dump -Fc` + verificación `SHA-256` + retención automática de 30 días):

- **Windows (PowerShell)**:
  ```powershell
  # Crear respaldo verificado en .\backups\
  powershell -ExecutionPolicy Bypass -File .\scripts\backup-db.ps1

  # Restaurar verificando integridad SHA-256
  powershell -ExecutionPolicy Bypass -File .\scripts\restore-db.ps1 -DumpFile .\backups\barberia_YYYYMMDD_HHMMSS.dump
  ```
- **Linux (cron diario a las 02:00 a. m.)**:
  ```cron
  0 2 * * * /opt/barberia/scripts/backup-db.sh >> /var/log/barberia-backup.log 2>&1
  ```
- **Recomendación 3-2-1**: sincronice la carpeta `backups/` cifrada hacia almacenamiento externo (S3 / Backblaze B2 / Google Cloud Storage) y pruebe una restauración trimestral.

---

## 6. Seguridad y Protección de Datos (OWASP + Ley 1581 de 2012)

- **Contraseñas y sesiones**: `Argon2id` con hash señuelo anti-enumeración; `accessToken` (`15m`) solo en memoria del navegador (nunca en `localStorage`); `refresh_token` en cookie `httpOnly`, `SameSite=Strict`, `Secure` en producción, con rotación atómica y revocación global si se detecta reutilización.
- **Control de acceso (RBAC y Anti-IDOR)**: verificación en base de datos en cada petición (`JwtAuthGuard`), rutas `/me/*` que derivan el `barberId` del JWT y bloqueo de citas/clientes ajenos.
- **Integridad y concurrencia**: bloqueo transaccional `SELECT ... FOR UPDATE` por barbero + restricción `EXCLUDE USING gist` en PostgreSQL (`appointment_no_overlap` y `timeblock_no_overlap`).
- **Protección contra abuso**: `Helmet`, CSP en Nginx, límite de cuerpo HTTP a `64kb`, `ThrottlerGuard` (`5 req/min` en login, `10 req/min` en creación pública) y máximo 3 citas futuras activas por cliente.
- **Ley 1581 de 2012 (Colombia)**: autorización previa, expresa y versionada obligatoria al reservar; minimización de datos para barberos (`GET /me/clients/:id` solo expone nombre y teléfono de sus propios clientes); ausencia de telemetría de terceros y endpoint administrativo de **anonimización irreversible** (`POST /api/v1/clients/:id/anonymize`).

---

## 7. Configuración pendiente: WhatsApp Business Cloud API (Meta)

El sistema no incluye credenciales inventadas. Para activar el despacho automático cada minuto:
1. Cree una aplicación Business en Meta for Developers y obtenga `WHATSAPP_PHONE_NUMBER_ID` y un token permanente (`WHATSAPP_ACCESS_TOKEN`).
2. Configure en `.env` / `.env.prod`:
   ```env
   WHATSAPP_ENABLED=true
   WHATSAPP_PHONE_NUMBER_ID=<su_phone_number_id>
   WHATSAPP_ACCESS_TOKEN=<su_token_permanente_meta>
   WHATSAPP_API_VERSION=v21.0
   ```
3. Opcionalmente defina los nombres de sus plantillas aprobadas en `es_CO`: `WHATSAPP_TEMPLATE_CONFIRMATION`, `WHATSAPP_TEMPLATE_REMINDER_24H`, `WHATSAPP_TEMPLATE_REMINDER_1H`, `WHATSAPP_TEMPLATE_MODIFICATION`, `WHATSAPP_TEMPLATE_CANCELLATION`.
4. Supervise el estado del canal, envíos e intentos desde el panel administrativo en `/panel/notificaciones`.
