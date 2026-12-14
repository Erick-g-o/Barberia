import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import type { NotificationType, Prisma } from '@prisma/client';
import { buildPublicToken } from '../../common/crypto.util.js';
import type { DbClient } from '../../prisma/db.types.js';
import { PrismaService } from '../../prisma/prisma.module.js';
import type { NotificationListQueryDto } from './notifications.dto.js';
import { WhatsAppProvider } from './whatsapp.provider.js';

export const MAX_NOTIFICATION_ATTEMPTS = 5;

/** Backoff exponencial en minutos: intento 1 -> 1m, 2 -> 4m, 3 -> 16m, 4 -> 60m. */
export function computeNextRetry(attempts: number, now = new Date()): Date {
  const delaysMin = [1, 4, 16, 60];
  const mins = delaysMin[Math.min(Math.max(attempts - 1, 0), delaysMin.length - 1)];
  return new Date(now.getTime() + mins * 60_000);
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger('NotificationsService');
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly whatsapp: WhatsAppProvider,
    private readonly config: ConfigService,
  ) {}

  enqueue(db: DbClient, appointmentId: string, type: NotificationType, scheduledFor = new Date()) {
    return db.notification.create({ data: { appointmentId, type, scheduledFor } });
  }

  /** Programa el aviso inmediato (confirmación o modificación) y los recordatorios futuros de 24 h y 1 h. */
  async scheduleForAppointment(
    db: DbClient,
    appointment: { id: string; startsAt: Date },
    first: 'CONFIRMATION' | 'MODIFICATION',
  ): Promise<void> {
    const now = Date.now();
    const rows: { appointmentId: string; type: NotificationType; scheduledFor: Date }[] = [
      { appointmentId: appointment.id, type: first, scheduledFor: new Date(now) },
    ];
    const r24 = new Date(appointment.startsAt.getTime() - 24 * 3_600_000);
    const r1 = new Date(appointment.startsAt.getTime() - 3_600_000);
    if (r24.getTime() > now) {
      rows.push({ appointmentId: appointment.id, type: 'REMINDER_24H', scheduledFor: r24 });
    }
    if (r1.getTime() > now) {
      rows.push({ appointmentId: appointment.id, type: 'REMINDER_1H', scheduledFor: r1 });
    }
    await db.notification.createMany({ data: rows });
  }

  cancelPending(db: DbClient, appointmentId: string) {
    return db.notification.updateMany({
      where: { appointmentId, status: 'PENDING' },
      data: { status: 'CANCELLED' },
    });
  }

  // ------------------------------------------------------------------ Estado y administración

  async getStatusSummary() {
    const channel = this.whatsapp.getStatus();
    const grouped = await this.prisma.notification.groupBy({
      by: ['status'],
      _count: { _all: true },
    });
    const counts = { PENDING: 0, SENT: 0, FAILED: 0, CANCELLED: 0 };
    for (const row of grouped) {
      counts[row.status] = row._count._all;
    }
    return { channel, counts };
  }

  async list(q: NotificationListQueryDto) {
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 30;
    const where: Prisma.NotificationWhereInput = {
      ...(q.status && { status: q.status }),
      ...(q.type && { type: q.type }),
    };
    const [items, total] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        orderBy: { scheduledFor: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          appointment: {
            select: {
              id: true,
              startsAt: true,
              status: true,
              client: { select: { firstName: true, lastName: true, phone: true } },
              barber: { select: { displayName: true } },
              service: { select: { name: true } },
            },
          },
        },
      }),
      this.prisma.notification.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  async retryManual(id: string) {
    const notif = await this.prisma.notification.findUnique({ where: { id } });
    if (!notif) throw new NotFoundException('Notificación no encontrada');
    if (notif.status === 'SENT' || notif.status === 'CANCELLED') {
      throw new ConflictException({
        code: 'CANNOT_RETRY',
        message: 'Solo se pueden reintentar notificaciones pendientes o fallidas',
      });
    }
    const channel = this.whatsapp.getStatus();
    if (!channel.enabled || !channel.configured) {
      throw new ConflictException({
        code: 'WHATSAPP_NOT_CONFIGURED',
        message:
          channel.missingEnvVars.length > 0
            ? `Configura primero en .env: ${channel.missingEnvVars.join(', ')} y WHATSAPP_ENABLED=true`
            : 'Activa WHATSAPP_ENABLED=true en .env para despachar mensajes reales a Meta',
      });
    }
    await this.prisma.notification.update({
      where: { id },
      data: { status: 'PENDING', nextRetryAt: new Date() },
    });
    await this.dispatchOne(id);
    return this.prisma.notification.findUnique({ where: { id } });
  }

  // ------------------------------------------------------------------ Tarea programada y despacho

  @Cron(CronExpression.EVERY_MINUTE)
  async processDueQueue(): Promise<number> {
    if (process.env.NODE_ENV === 'test') return 0;
    const channel = this.whatsapp.getStatus();
    // Si no hay credenciales reales de Meta, no quemamos reintentos falsos: la cola espera configuración.
    if (!channel.enabled || !channel.configured) return 0;
    if (this.running) return 0;

    this.running = true;
    try {
      const dueIds = await this.claimDueBatch(20);
      for (const id of dueIds) {
        await this.dispatchOne(id);
      }
      return dueIds.length;
    } finally {
      this.running = false;
    }
  }

  /** Reclama hasta `limit` notificaciones vencidas usando FOR UPDATE SKIP LOCKED (seguro con múltiples instancias). */
  async claimDueBatch(limit = 20): Promise<string[]> {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ id: string }[]>`
        SELECT id
        FROM "Notification"
        WHERE status = 'PENDING'
          AND "scheduledFor" <= NOW()
          AND ("nextRetryAt" IS NULL OR "nextRetryAt" <= NOW())
        ORDER BY "scheduledFor" ASC
        LIMIT ${limit}
        FOR UPDATE SKIP LOCKED
      `;
      if (rows.length === 0) return [];
      const ids = rows.map((r) => r.id);
      // Reserva temporal de 2 minutos para evitar doble envío mientras responde HTTP de Meta.
      const leaseUntil = new Date(Date.now() + 2 * 60_000);
      await tx.notification.updateMany({
        where: { id: { in: ids } },
        data: { nextRetryAt: leaseUntil },
      });
      return ids;
    });
  }

  async dispatchOne(id: string): Promise<void> {
    const item = await this.prisma.notification.findUnique({
      where: { id },
      include: {
        appointment: {
          include: {
            client: true,
            barber: true,
            service: true,
          },
        },
      },
    });
    if (!item || item.status !== 'PENDING') return;

    // Si el cliente fue anonimizado, cancelamos la notificación para respetar Ley 1581.
    if (item.appointment.client.anonymizedAt || !/^\d+$/.test(item.appointment.client.phone)) {
      await this.prisma.notification.update({
        where: { id },
        data: { status: 'CANCELLED', lastError: 'Cliente anonimizado o sin teléfono válido' },
      });
      return;
    }

    const secret = String(this.config.get('JWT_REFRESH_SECRET'));
    const baseUrl = String(this.config.get('PUBLIC_BASE_URL') ?? 'http://localhost:4200').replace(/\/$/, '');
    const token = buildPublicToken(secret, item.appointmentId);
    const confirmationUrl = `${baseUrl}/cita/${token}`;
    const attempts = item.attempts + 1;

    try {
      const result = await this.whatsapp.send({
        toPhone: item.appointment.client.phone,
        type: item.type,
        clientFirstName: item.appointment.client.firstName,
        barberName: item.appointment.barber.displayName,
        serviceName: item.appointment.service.name,
        startsAt: item.appointment.startsAt,
        confirmationUrl,
      });

      await this.prisma.notification.update({
        where: { id },
        data: {
          status: 'SENT',
          attempts,
          providerMessageId: result.providerMessageId,
          sentAt: new Date(),
          lastError: null,
          nextRetryAt: null,
        },
      });
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message.slice(0, 400) : 'Error desconocido de envío';
      const exhausted = attempts >= MAX_NOTIFICATION_ATTEMPTS;
      await this.prisma.notification.update({
        where: { id },
        data: {
          status: exhausted ? 'FAILED' : 'PENDING',
          attempts,
          lastError: errorMsg,
          nextRetryAt: exhausted ? null : computeNextRetry(attempts),
        },
      });
      this.logger.warn(
        `Notificación ${id} falló (intento ${attempts}/${MAX_NOTIFICATION_ATTEMPTS}): ${errorMsg}`,
      );
    }
  }
}
