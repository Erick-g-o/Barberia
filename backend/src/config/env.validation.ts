/** Validación de variables de entorno al arrancar: si falta algo crítico, la app no inicia. */
export interface EnvConfig {
  DATABASE_URL: string;
  PORT: number;
  NODE_ENV: string;
  CORS_ORIGIN: string;
  JWT_ACCESS_SECRET: string;
  JWT_ACCESS_TTL: string;
  JWT_REFRESH_SECRET: string;
  JWT_REFRESH_TTL_DAYS: number;
}

export function validateEnv(raw: Record<string, unknown>): EnvConfig {
  const required = ['DATABASE_URL', 'CORS_ORIGIN', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'];
  const missing = required.filter((k) => !raw[k] || String(raw[k]).trim() === '');
  if (missing.length) {
    throw new Error(`Faltan variables de entorno obligatorias: ${missing.join(', ')}`);
  }
  for (const k of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET']) {
    if (String(raw[k]).length < 32) {
      throw new Error(`${k} debe tener al menos 32 caracteres`);
    }
  }
  if (raw.JWT_ACCESS_SECRET === raw.JWT_REFRESH_SECRET) {
    throw new Error('JWT_ACCESS_SECRET y JWT_REFRESH_SECRET deben ser distintos');
  }
  return {
    DATABASE_URL: String(raw.DATABASE_URL),
    PORT: Number(raw.PORT ?? 3000),
    NODE_ENV: String(raw.NODE_ENV ?? 'development'),
    CORS_ORIGIN: String(raw.CORS_ORIGIN),
    JWT_ACCESS_SECRET: String(raw.JWT_ACCESS_SECRET),
    JWT_ACCESS_TTL: String(raw.JWT_ACCESS_TTL ?? '15m'),
    JWT_REFRESH_SECRET: String(raw.JWT_REFRESH_SECRET),
    JWT_REFRESH_TTL_DAYS: Number(raw.JWT_REFRESH_TTL_DAYS ?? 7),
  };
}
