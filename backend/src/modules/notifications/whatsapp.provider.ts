import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NotificationType } from '@prisma/client';
import { formatHm, utcToLocal } from '../../common/time.util.js';

export interface WhatsAppSendInput {
  toPhone: string; // Formato internacional sin "+", ej. 573001234567
  type: NotificationType;
  clientFirstName: string;
  barberName: string;
  serviceName: string;
  startsAt: Date;
  confirmationUrl: string;
}

export interface WhatsAppSendResult {
  providerMessageId: string;
}

export interface WhatsAppChannelStatus {
  enabled: boolean;
  configured: boolean;
  apiVersion: string;
  missingEnvVars: string[];
}

/**
 * Integración con WhatsApp Business Cloud API oficial de Meta.
 * No inventa credenciales: si WHATSAPP_ENABLED !== 'true' o faltan variables,
 * informa el estado exacto de configuración pendiente.
 */
@Injectable()
export class WhatsAppProvider {
  private readonly logger = new Logger('WhatsAppProvider');

  constructor(private readonly config: ConfigService) {}

  getStatus(): WhatsAppChannelStatus {
    const enabled = String(this.config.get('WHATSAPP_ENABLED') ?? 'false').toLowerCase() === 'true';
    const phoneId = String(this.config.get('WHATSAPP_PHONE_NUMBER_ID') ?? '').trim();
    const token = String(this.config.get('WHATSAPP_ACCESS_TOKEN') ?? '').trim();
    const apiVersion = String(this.config.get('WHATSAPP_API_VERSION') ?? 'v21.0').trim();

    const missingEnvVars: string[] = [];
    if (!phoneId) missingEnvVars.push('WHATSAPP_PHONE_NUMBER_ID');
    if (!token) missingEnvVars.push('WHATSAPP_ACCESS_TOKEN');

    return {
      enabled,
      configured: missingEnvVars.length === 0,
      apiVersion,
      missingEnvVars,
    };
  }

  buildMessageBody(input: WhatsAppSendInput): string {
    const local = utcToLocal(input.startsAt);
    const timeLabel = formatHm(local.minutes);
    const base = `${local.date} a las ${timeLabel} con ${input.barberName} (${input.serviceName})`;

    switch (input.type) {
      case 'CONFIRMATION':
        return `Hola ${input.clientFirstName}, tu cita en la barbería quedó confirmada para el ${base}. Gestiona o consulta tu cita aquí: ${input.confirmationUrl}`;
      case 'REMINDER_24H':
        return `Hola ${input.clientFirstName}, te recordamos tu cita mañana (${base}). Detalles: ${input.confirmationUrl}`;
      case 'REMINDER_1H':
        return `Hola ${input.clientFirstName}, tu cita es en 1 hora (${base}). ¡Te esperamos!`;
      case 'MODIFICATION':
        return `Hola ${input.clientFirstName}, tu cita fue reprogramada para el ${base}. Ver comprobante: ${input.confirmationUrl}`;
      case 'CANCELLATION':
        return `Hola ${input.clientFirstName}, tu cita programada para el ${base} ha sido cancelada.`;
    }
  }

  async send(input: WhatsAppSendInput): Promise<WhatsAppSendResult> {
    const status = this.getStatus();
    if (!status.enabled || !status.configured) {
      const reason = !status.enabled
        ? 'WHATSAPP_ENABLED=false'
        : `Faltan variables: ${status.missingEnvVars.join(', ')}`;
      throw new Error(`Integración WhatsApp pendiente de credenciales de Meta (${reason})`);
    }

    const phoneId = String(this.config.get('WHATSAPP_PHONE_NUMBER_ID')).trim();
    const token = String(this.config.get('WHATSAPP_ACCESS_TOKEN')).trim();
    const url = `https://graph.facebook.com/${status.apiVersion}/${encodeURIComponent(phoneId)}/messages`;

    // Plantilla opcional aprobada por Meta si se configuró WHATSAPP_TEMPLATE_<TYPE>; si no, mensaje de texto estándar.
    const templateName = String(this.config.get(`WHATSAPP_TEMPLATE_${input.type}`) ?? '').trim();
    const local = utcToLocal(input.startsAt);
    const payload = templateName
      ? {
          messaging_product: 'whatsapp',
          to: input.toPhone,
          type: 'template',
          template: {
            name: templateName,
            language: { code: 'es_CO' },
            components: [
              {
                type: 'body',
                parameters: [
                  { type: 'text', text: input.clientFirstName },
                  { type: 'text', text: `${local.date} ${formatHm(local.minutes)}` },
                  { type: 'text', text: input.barberName },
                  { type: 'text', text: input.serviceName },
                ],
              },
            ],
          },
        }
      : {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: input.toPhone,
          type: 'text',
          text: { preview_url: false, body: this.buildMessageBody(input) },
        };

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    });

    const data = (await res.json().catch(() => ({}))) as {
      messages?: { id?: string }[];
      error?: { message?: string; code?: number };
    };

    if (!res.ok) {
      const errMsg = data?.error?.message ?? `HTTP ${res.status}`;
      this.logger.warn(`Error de Meta Cloud API (${res.status}): ${errMsg}`);
      throw new Error(`Meta API error: ${errMsg}`);
    }

    const providerMessageId = data.messages?.[0]?.id;
    if (!providerMessageId) {
      throw new Error('Meta Cloud API no devolvió identificador de mensaje');
    }
    return { providerMessageId };
  }
}
