/**
 * Normaliza un celular colombiano al formato internacional sin "+" (57XXXXXXXXXX).
 * Solo se aceptan celulares (inician en 3) porque el canal de notificación es WhatsApp.
 */
export function normalizeColombianPhone(raw: string): string | null {
  const digits = raw.replace(/[\s().-]/g, '').replace(/^\+/, '');
  if (!/^\d+$/.test(digits)) return null;
  if (/^3\d{9}$/.test(digits)) return `57${digits}`;
  if (/^573\d{9}$/.test(digits)) return digits;
  return null;
}
