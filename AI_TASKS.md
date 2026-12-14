# AI_TASKS.md — Distribución y estado de tareas

| Fase | Tarea | Modelo asignado | Nivel | Estado |
|---|---|---|---|---|
| 1 | Arquitectura, ER, endpoints, permisos, concurrencia | Claude Sonnet 5.5 | Medium | Completada y aprobada |
| 1 | Revisión secundaria | Gemini 4 Neon | Medium | **No ejecutada** (no estaba activo en la sesión) |
| 2 | Configuración del monorepo | Claude Sonnet 5.5 | Medium | Completada y aprobada |
| 3 | Backend completo, seed, pruebas unitarias y e2e de concurrencia | Claude Sonnet 5.5 + Gemini 4 Carbon | Medium | Completada y aprobada |
| 3 | Revisión seguridad/concurrencia | Claude Opus 5.5 | High (solo si es necesario) | **No requerida** |
| 4 | Frontend Angular completo (público + panel barbero + panel admin) | Gemini 4 Carbon | Medium | Completada y aprobada |
| 5 | Integración (frontend ↔ backend, QR, WhatsApp Cloud API + cron, stats y 5 barberos) | Gemini 4 Carbon | Medium | Completada y aprobada |
| 6 | Pruebas integrales exhaustivas (59 pruebas: unitarias, e2e y concurrencia) | Gemini 4 Carbon | Medium | Completada y aprobada |
| 6 | Revisión especializada de problemas críticos | Claude Opus 5.5 | High (solo si hay problemas críticos) | **No requerida** (0 fallos críticos) |
| 7 | Producción, contenedores no-root, backups verificados y documentación final | Gemini 4 Carbon | Medium | **Completada** |

## Registro de decisiones técnicas
- D1: Zona horaria fija `America/Bogota` (UTC-5 sin DST), fechas almacenadas en UTC (`timestamptz`).
- D2: Anti-solapamiento en dos capas: `SELECT ... FOR UPDATE` sobre `Barber` + restricción `EXCLUDE USING gist` en PostgreSQL.
- D3: Argon2id con hash señuelo anti-enumeración, JWT de acceso (`15m`) solo en memoria + refresh token en cookie `httpOnly` rotativa con detección de robo.
- D4: Cola transaccional de notificaciones en BD procesada cada minuto con `FOR UPDATE SKIP LOCKED` y backoff exponencial (`1m, 4m, 16m, 60m`, máx. 5 intentos).
- D5: Prisma fijado en v6; backend en ESM.
- D6: Sin telemetría de terceros y anonimización de clientes conforme a la Ley 1581 de 2012.
- D7: Descansos diarios recurrentes (`breakStart`, `breakEnd`) en `WorkingSchedule` y base `barberia_test` aislada para pruebas e2e.
- D8: Frontend Angular con componentes standalone lazy-loaded, `<dialog>` HTML nativo accesible y proxy `/api` para cookies `SameSite=Strict`.
- D9: `WhatsAppProvider` conectado a `graph.facebook.com` sin credenciales inventadas.
- D10: Suite integral de 59 pruebas automatizadas reales (`51` backend + `8` frontend).
- D11: Contenedores multi-stage con usuarios no-root (`node` y `nginx-unprivileged`), `trust proxy` y límite `64kb` en HTTP, y backups `pg_dump -Fc` verificados con `SHA-256`.
