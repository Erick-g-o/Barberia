-- Endurecimiento de privilegios en PostgreSQL para producción (ejecutar una vez tras aplicar migraciones con el usuario propietario).
-- Crea un rol de aplicación con privilegios mínimos: sin DDL y con solo INSERT + SELECT sobre "AuditLog".

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'barberia_app') THEN
    CREATE ROLE barberia_app LOGIN PASSWORD 'REEMPLACE_CON_CLAVE_ALEATORIA_LARGA';
  END IF;
END
$$;

GRANT CONNECT ON DATABASE barberia TO barberia_app;
GRANT USAGE ON SCHEMA public TO barberia_app;

-- Permisos estándar de operación sobre las tablas de negocio
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO barberia_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO barberia_app;

-- Defensa en profundidad sobre Auditoría: además del trigger inmutable, se revocan UPDATE, DELETE y TRUNCATE
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE "AuditLog" FROM barberia_app;
