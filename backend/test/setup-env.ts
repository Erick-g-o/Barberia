import { readFileSync } from 'node:fs';

/**
 * Las pruebas e2e usan SIEMPRE la base `barberia_test`, nunca la de desarrollo.
 * Se toma la conexión de backend/.env y se cambia el nombre de la base de datos.
 */
const envText = readFileSync(new URL('../.env', import.meta.url), 'utf8');
for (const line of envText.split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
}
const url = process.env.DATABASE_URL;
if (!url || !/\/barberia\?/.test(url)) {
  throw new Error('DATABASE_URL de desarrollo no reconocida: no se puede derivar la base de pruebas');
}
process.env.DATABASE_URL = url.replace('/barberia?', '/barberia_test?');
process.env.NODE_ENV = 'test';
