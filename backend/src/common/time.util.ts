/**
 * Utilidades de tiempo para la zona horaria de la barbería.
 * America/Bogota es UTC-5 todo el año (sin horario de verano), por lo que un
 * desfase fijo es correcto. Las fechas se guardan en UTC en la base de datos.
 */
const OFFSET_MIN = 5 * 60;
const DAY_MS = 24 * 60 * 60 * 1000;

export function isValidHm(hm: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(hm);
}

/** "08:30" -> 510 (minutos desde la medianoche). */
export function parseHm(hm: string): number {
  if (!isValidHm(hm)) throw new Error(`Hora inválida: ${hm}`);
  return Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
}

export function formatHm(minutes: number): string {
  const h = String(Math.floor(minutes / 60)).padStart(2, '0');
  const m = String(minutes % 60).padStart(2, '0');
  return `${h}:${m}`;
}

/** Valida "YYYY-MM-DD" (rechaza fechas inexistentes como 2026-02-31). */
export function isValidDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const d = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date;
}

/** Fecha local + minutos desde medianoche local -> instante UTC. */
export function localToUtc(date: string, minutes: number): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 0, minutes + OFFSET_MIN));
}

export interface LocalParts {
  date: string;
  minutes: number;
  weekday: number;
}

/** Instante UTC -> fecha local, minutos desde medianoche y día de la semana (0 = domingo). */
export function utcToLocal(instant: Date): LocalParts {
  const shifted = new Date(instant.getTime() - OFFSET_MIN * 60_000);
  return {
    date: shifted.toISOString().slice(0, 10),
    minutes: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
    weekday: shifted.getUTCDay(),
  };
}

export function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

export function addDays(date: string, days: number): string {
  return new Date(new Date(`${date}T00:00:00Z`).getTime() + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

export function todayLocal(now: Date = new Date()): string {
  return utcToLocal(now).date;
}

export const MS_PER_DAY = DAY_MS;
