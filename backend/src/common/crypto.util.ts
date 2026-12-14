import { createHash, createHmac } from 'node:crypto';

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function hmacHex(secret: string, value: string): string {
  return createHmac('sha256', secret).update(value).digest('hex');
}

/**
 * Token público de una cita: HMAC determinista del id con dominio separado.
 * Se puede reconstruir en el servidor (para enlaces de WhatsApp) sin guardarlo en claro;
 * en la base de datos solo se guarda su hash SHA-256.
 */
export function buildPublicToken(secret: string, appointmentId: string): string {
  return createHmac('sha256', secret)
    .update(`appointment-public-token:${appointmentId}`)
    .digest('base64url');
}

export const PUBLIC_TOKEN_REGEX = /^[A-Za-z0-9_-]{43}$/;
