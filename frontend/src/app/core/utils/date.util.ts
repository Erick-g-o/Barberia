/** Formateo y utilidades de fecha/hora en la zona horaria America/Bogota (es-CO). */

const TZ = 'America/Bogota';

const dateFmt = new Intl.DateTimeFormat('es-CO', {
  timeZone: TZ,
  weekday: 'short',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const longDateFmt = new Intl.DateTimeFormat('es-CO', {
  timeZone: TZ,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

const timeFmt = new Intl.DateTimeFormat('es-CO', {
  timeZone: TZ,
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});

const hm24Fmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const isoDateFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const copFmt = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
});

export function todayBogota(): string {
  return isoDateFmt.format(new Date());
}

export function isoToBogotaDate(iso: string): string {
  return isoDateFmt.format(new Date(iso));
}

export function addDaysYmd(ymd: string, days: number): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Convierte fecha local YYYY-MM-DD y hora HH:mm de Bogotá (UTC-5) a ISO UTC. */
export function bogotaLocalToIso(ymd: string, hm: string): string {
  return new Date(`${ymd}T${hm}:00-05:00`).toISOString();
}

export function isoToBogotaHm24(iso: string): string {
  return hm24Fmt.format(new Date(iso));
}

export function formatShortDate(isoOrYmd: string): string {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(isoOrYmd) ? new Date(`${isoOrYmd}T12:00:00-05:00`) : new Date(isoOrYmd);
  return dateFmt.format(d);
}

export function formatLongDate(isoOrYmd: string): string {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(isoOrYmd) ? new Date(`${isoOrYmd}T12:00:00-05:00`) : new Date(isoOrYmd);
  return longDateFmt.format(d);
}

export function formatTime(iso: string): string {
  return timeFmt.format(new Date(iso));
}

export function formatDateTime(iso: string): string {
  return `${formatShortDate(iso)} · ${formatTime(iso)}`;
}

export function formatCop(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return 'A consultar';
  const n = Number(value);
  return Number.isFinite(n) ? copFmt.format(n) : 'A consultar';
}

export const WEEKDAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'] as const;

export function extractApiError(err: unknown, fallback = 'No se pudo completar la solicitud'): {
  code: string;
  message: string;
  details?: unknown;
} {
  const httpErr = err as { error?: { code?: string; message?: string; details?: unknown }; message?: string } | null;
  if (httpErr?.error && typeof httpErr.error === 'object') {
    const msg = typeof httpErr.error.message === 'string' ? httpErr.error.message : fallback;
    const det = Array.isArray(httpErr.error.details) ? ` (${httpErr.error.details.join(', ')})` : '';
    return {
      code: httpErr.error.code ?? 'ERROR',
      message: `${msg}${det}`,
      details: httpErr.error.details,
    };
  }
  return { code: 'NETWORK_ERROR', message: fallback };
}
