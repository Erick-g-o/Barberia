import { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeNextRetry } from './notifications.service.js';
import { WhatsAppProvider } from './whatsapp.provider.js';

function mockConfig(values: Record<string, string>): ConfigService {
  return {
    get: (key: string) => values[key],
  } as unknown as ConfigService;
}

describe('WhatsAppProvider y backoff de notificaciones', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reporta credenciales pendientes cuando no hay variables de Meta configuradas', async () => {
    const provider = new WhatsAppProvider(mockConfig({ WHATSAPP_ENABLED: 'false' }));
    const status = provider.getStatus();
    expect(status.enabled).toBe(false);
    expect(status.configured).toBe(false);
    expect(status.missingEnvVars).toEqual(['WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_ACCESS_TOKEN']);

    await expect(
      provider.send({
        toPhone: '573001234567',
        type: 'CONFIRMATION',
        clientFirstName: 'Carlos',
        barberName: 'Mateo',
        serviceName: 'Corte de cabello',
        startsAt: new Date('2030-06-10T14:00:00.000Z'),
        confirmationUrl: 'http://localhost:4200/cita/abc',
      }),
    ).rejects.toThrow(/pendiente de credenciales/);
  });

  it('envía petición real a Meta Graph API cuando WHATSAPP_ENABLED=true y devuelve providerMessageId', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ messages: [{ id: 'wamid.TEST12345' }] }),
    } as Response);

    const provider = new WhatsAppProvider(
      mockConfig({
        WHATSAPP_ENABLED: 'true',
        WHATSAPP_PHONE_NUMBER_ID: '10987654321',
        WHATSAPP_ACCESS_TOKEN: 'EAATestToken',
        WHATSAPP_API_VERSION: 'v21.0',
      }),
    );

    const res = await provider.send({
      toPhone: '573001234567',
      type: 'REMINDER_24H',
      clientFirstName: 'Ana',
      barberName: 'Mateo',
      serviceName: 'Corte de cabello',
      startsAt: new Date('2030-06-10T14:00:00.000Z'),
      confirmationUrl: 'http://localhost:4200/cita/xyz',
    });

    expect(res.providerMessageId).toBe('wamid.TEST12345');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0][0]).toBe('https://graph.facebook.com/v21.0/10987654321/messages');
  });

  it('calcula backoff exponencial creciente (1m, 4m, 16m, 60m)', () => {
    const base = new Date('2030-01-01T00:00:00.000Z');
    expect(computeNextRetry(1, base).getTime() - base.getTime()).toBe(1 * 60_000);
    expect(computeNextRetry(2, base).getTime() - base.getTime()).toBe(4 * 60_000);
    expect(computeNextRetry(3, base).getTime() - base.getTime()).toBe(16 * 60_000);
    expect(computeNextRetry(4, base).getTime() - base.getTime()).toBe(60 * 60_000);
  });
});
