import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { buildPublicToken, sha256Hex } from '../../common/crypto.util.js';
import { isExclusionViolation } from '../../common/db-errors.js';
import type { AuthUser } from '../../common/decorators.js';
import { normalizeColombianPhone } from '../../common/phone.util.js';
import { addDays, isValidDate, localToUtc, todayLocal } from '../../common/time.util.js';
import { TX_OPTIONS, type DbClient } from '../../prisma/db.types.js';
import { PrismaService } from '../../prisma/prisma.module.js';
import { AuditService } from '../audit/audit.service.js';
import { AvailabilityService } from '../availability/availability.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { SettingsService } from '../settings/settings.service.js';
import type { ListAppointmentsQueryDto } from './appointments.dto.js';

const MAX_ACTIVE_PER_CLIENT = 3;
const CONSENT_VERSION = 'v1';

const DETAIL_INCLUDE = {
  client: { select: { id: true, firstName: true, lastName: true, phone: true } },
  service: { select: { id: true, name: true } },
  barber: { select: { id: true, displayName: true } },
} satisfies Prisma.AppointmentInclude;

export interface BookingInput {
  client: { firstName: string; lastName: string; phone: string; email: string };
  serviceId: string;
  barberId: string;
  startsAt: Date;
  source: 'PUBLIC' | 'STAFF';
  actorUserId: string | null;
  ip?: string;
}

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly availability: AvailabilityService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly config: ConfigService,
  ) {}

  private get tokenSecret(): string {
    return String(this.config.get('JWT_REFRESH_SECRET'));
  }

  // ------------------------------------------------------------------ Crear

  async createBooking(input: BookingInput) {
    const phone = normalizeColombianPhone(input.client.phone);
    if (!phone) {
      throw new BadRequestException({ code: 'INVALID_PHONE', message: 'Ingrese un celular colombiano válido de 10 dígitos' });
    }
    const staff = input.source === 'STAFF';
    const service = await this.prisma.service.findFirst({ where: { id: input.serviceId, isActive: true } });
    if (!service) throw new NotFoundException({ code: 'SERVICE_NOT_FOUND', message: 'Servicio no disponible' });

    const startsAt = input.startsAt;
    const endsAt = new Date(startsAt.getTime() + service.durationMinutes * 60_000);
    const id = randomUUID();
    const token = buildPublicToken(this.tokenSecret, id);

    try {
      const appointment = await this.prisma.$transaction(async (tx) => {
        // 1) Serializa todo lo que ocurra sobre la agenda de este barbero.
        await this.availability.lockBarber(tx, input.barberId);
        // 2) Con el candado tomado, valida reglas y disponibilidad real.
        await this.availability.assertBookable(tx, input.barberId, startsAt, endsAt, { staff });

        // El cliente se identifica por teléfono. Un cliente existente NO se sobrescribe desde el flujo público
        // (evita que un tercero altere los datos de otra persona usando su número).
        const client = await tx.client.upsert({
          where: { phone },
          update: { dataConsentAt: new Date(), dataConsentVersion: CONSENT_VERSION },
          create: {
            firstName: input.client.firstName,
            lastName: input.client.lastName,
            phone,
            email: input.client.email.toLowerCase(),
            dataConsentAt: new Date(),
            dataConsentVersion: CONSENT_VERSION,
          },
        });

        if (!staff) {
          const active = await tx.appointment.count({
            where: { clientId: client.id, status: 'CONFIRMED', endsAt: { gt: new Date() } },
          });
          if (active >= MAX_ACTIVE_PER_CLIENT) {
            throw new ConflictException({
              code: 'TOO_MANY_ACTIVE',
              message: `Ya tiene ${MAX_ACTIVE_PER_CLIENT} citas pendientes. Cancele una o espere a que se cumpla`,
            });
          }
        }

        const created = await tx.appointment.create({
          data: {
            id,
            clientId: client.id,
            barberId: input.barberId,
            serviceId: service.id,
            startsAt,
            endsAt,
            durationSnapshot: service.durationMinutes,
            priceSnapshot: service.price,
            publicTokenHash: sha256Hex(token),
            source: input.source,
          },
          include: DETAIL_INCLUDE,
        });
        await this.notifications.scheduleForAppointment(tx, created, 'CONFIRMATION');
        await this.audit.log(tx, {
          actorUserId: input.actorUserId,
          action: 'APPOINTMENT_CREATE',
          entityType: 'Appointment',
          entityId: id,
          clientId: client.id,
          barberId: input.barberId,
          reason: staff ? 'Cita creada por el personal' : 'Reserva realizada por el cliente (página pública)',
          after: { startsAt, endsAt, serviceId: service.id, source: input.source },
          ip: input.ip,
        });
        return created;
      }, TX_OPTIONS);
      return { appointment, token };
    } catch (e) {
      if (isExclusionViolation(e)) {
        throw new ConflictException({ code: 'SLOT_TAKEN', message: 'El horario ya fue reservado por otra persona' });
      }
      throw e;
    }
  }

  // ------------------------------------------------------------------ Consultar

  /** Barbero: solo ve lo suyo (404 para no revelar la existencia de citas ajenas). */
  private scopeWhere(actor: AuthUser): Prisma.AppointmentWhereInput {
    if (actor.role === 'ADMIN') return {};
    if (!actor.barberId) throw new ForbiddenException();
    return { barberId: actor.barberId };
  }

  async list(actor: AuthUser, q: ListAppointmentsQueryDto) {
    if (q.from && !isValidDate(q.from)) throw new BadRequestException('Fecha "from" no válida');
    if (q.to && !isValidDate(q.to)) throw new BadRequestException('Fecha "to" no válida');
    const from = q.from ?? todayLocal();
    const where: Prisma.AppointmentWhereInput = {
      AND: [
        this.scopeWhere(actor),
        { startsAt: { gte: localToUtc(from, 0), ...(q.to && { lt: localToUtc(addDays(q.to, 1), 0) }) } },
        ...(q.barberId && actor.role === 'ADMIN' ? [{ barberId: q.barberId }] : []),
        ...(q.clientId ? [{ clientId: q.clientId }] : []),
        ...(q.status ? [{ status: q.status }] : []),
      ],
    };
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 50;
    const [items, total] = await Promise.all([
      this.prisma.appointment.findMany({
        where,
        include: DETAIL_INCLUDE,
        orderBy: { startsAt: 'asc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.appointment.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  async getOne(id: string, actor: AuthUser) {
    const appt = await this.prisma.appointment.findFirst({
      where: { id, ...this.scopeWhere(actor) },
      include: DETAIL_INCLUDE,
    });
    if (!appt) throw new NotFoundException('Cita no encontrada');
    return appt;
  }

  // ------------------------------------------------------------------ Reprogramar

  async reschedule(
    id: string,
    dto: { startsAt: Date; barberId?: string; reason: string },
    actor: AuthUser,
    ip?: string,
  ) {
    const current = await this.getOne(id, actor);
    if (dto.barberId && dto.barberId !== current.barberId && actor.role !== 'ADMIN') {
      throw new ForbiddenException('Solo el administrador puede cambiar la cita a otro barbero');
    }
    const newBarberId = dto.barberId ?? current.barberId;
    const endsAt = new Date(dto.startsAt.getTime() + current.durationSnapshot * 60_000);

    try {
      return await this.prisma.$transaction(async (tx) => {
        // Orden estable de bloqueo (por id) para evitar interbloqueos al mover entre barberos.
        for (const barberId of [...new Set([current.barberId, newBarberId])].sort()) {
          await this.availability.lockBarber(tx, barberId, barberId === newBarberId);
        }
        const before = await tx.appointment.findUnique({ where: { id } });
        if (!before || before.status !== 'CONFIRMED') {
          throw new ConflictException({ code: 'NOT_EDITABLE', message: 'Solo se pueden reprogramar citas confirmadas' });
        }
        await this.availability.assertBookable(tx, newBarberId, dto.startsAt, endsAt, {
          staff: true,
          excludeAppointmentId: id,
        });
        const after = await tx.appointment.update({
          where: { id },
          data: { startsAt: dto.startsAt, endsAt, barberId: newBarberId },
          include: DETAIL_INCLUDE,
        });
        await this.notifications.cancelPending(tx, id);
        await this.notifications.scheduleForAppointment(tx, after, 'MODIFICATION');
        await this.audit.log(tx, {
          actorUserId: actor.userId,
          action: 'APPOINTMENT_RESCHEDULE',
          entityType: 'Appointment',
          entityId: id,
          clientId: before.clientId,
          barberId: newBarberId,
          reason: dto.reason,
          before: { startsAt: before.startsAt, endsAt: before.endsAt, barberId: before.barberId },
          after: { startsAt: after.startsAt, endsAt: after.endsAt, barberId: after.barberId },
          ip,
        });
        return after;
      }, TX_OPTIONS);
    } catch (e) {
      if (isExclusionViolation(e)) {
        throw new ConflictException({ code: 'SLOT_TAKEN', message: 'El horario ya fue reservado por otra persona' });
      }
      throw e;
    }
  }

  // ------------------------------------------------------------------ Cancelar

  /** Cancelación atómica: `updateMany` con condición de estado evita cancelar dos veces. */
  private async cancelInternal(
    db: DbClient,
    id: string,
    reason: string,
    actorUserId: string | null,
    ip?: string,
  ): Promise<void> {
    const before = await db.appointment.findUnique({ where: { id } });
    const result = await db.appointment.updateMany({
      where: { id, status: 'CONFIRMED' },
      data: { status: 'CANCELLED', cancelReason: reason },
    });
    if (!before || result.count === 0) {
      throw new ConflictException({ code: 'NOT_EDITABLE', message: 'La cita ya no está confirmada' });
    }
    await this.notifications.cancelPending(db, id);
    await this.notifications.enqueue(db, id, 'CANCELLATION');
    await this.audit.log(db, {
      actorUserId,
      action: 'APPOINTMENT_CANCEL',
      entityType: 'Appointment',
      entityId: id,
      clientId: before.clientId,
      barberId: before.barberId,
      reason,
      before: { status: before.status, startsAt: before.startsAt },
      after: { status: 'CANCELLED' },
      ip,
    });
  }

  async cancel(id: string, reason: string, actor: AuthUser, ip?: string) {
    await this.getOne(id, actor); // verifica alcance (404 si no es suyo)
    await this.prisma.$transaction((tx) => this.cancelInternal(tx, id, reason, actor.userId, ip), TX_OPTIONS);
    return this.getOne(id, actor);
  }

  // ------------------------------------------------------------------ Estado

  async changeStatus(id: string, status: 'COMPLETED' | 'NO_SHOW', reason: string | undefined, actor: AuthUser, ip?: string) {
    const current = await this.getOne(id, actor);
    await this.prisma.$transaction(async (tx) => {
      const result = await tx.appointment.updateMany({
        where: { id, status: 'CONFIRMED', startsAt: { lte: new Date() } },
        data: { status },
      });
      if (result.count === 0) {
        throw new ConflictException({
          code: 'INVALID_STATE',
          message: 'Solo se puede marcar una cita confirmada que ya haya comenzado',
        });
      }
      await this.notifications.cancelPending(tx, id);
      await this.audit.log(tx, {
        actorUserId: actor.userId,
        action: status === 'COMPLETED' ? 'APPOINTMENT_COMPLETE' : 'APPOINTMENT_NO_SHOW',
        entityType: 'Appointment',
        entityId: id,
        clientId: current.clientId,
        barberId: current.barberId,
        reason: reason ?? (status === 'COMPLETED' ? 'Cita atendida' : 'El cliente no asistió'),
        before: { status: current.status },
        after: { status },
        ip,
      });
    }, TX_OPTIONS);
    return this.getOne(id, actor);
  }

  // ------------------------------------------------------------------ Acceso público por token

  private async findByToken(token: string) {
    return this.prisma.appointment.findUnique({
      where: { publicTokenHash: sha256Hex(token) },
      include: {
        service: { select: { name: true, durationMinutes: true } },
        barber: { select: { displayName: true } },
        client: { select: { firstName: true } },
      },
    });
  }

  async getPublic(token: string) {
    const appt = await this.findByToken(token);
    if (!appt) throw new NotFoundException('Cita no encontrada');
    const shop = await this.settings.get();
    const deadline = new Date(appt.startsAt.getTime() - shop.clientCancelHours * 3_600_000);
    return {
      status: appt.status,
      startsAt: appt.startsAt,
      endsAt: appt.endsAt,
      service: appt.service,
      barber: appt.barber,
      clientFirstName: appt.client.firstName,
      canCancel: appt.status === 'CONFIRMED' && deadline > new Date(),
      cancelDeadline: deadline,
    };
  }

  async cancelPublic(token: string, ip?: string) {
    const appt = await this.findByToken(token);
    if (!appt) throw new NotFoundException('Cita no encontrada');
    const shop = await this.settings.get();
    const deadline = new Date(appt.startsAt.getTime() - shop.clientCancelHours * 3_600_000);
    if (deadline <= new Date()) {
      throw new ConflictException({
        code: 'CANCEL_WINDOW_CLOSED',
        message: `Solo puede cancelar hasta ${shop.clientCancelHours} hora(s) antes. Comuníquese con la barbería`,
      });
    }
    await this.prisma.$transaction(
      (tx) => this.cancelInternal(tx, appt.id, 'Cancelada por el cliente', null, ip),
      TX_OPTIONS,
    );
    return this.getPublic(token);
  }

  publicConfirmationUrl(token: string): string {
    const base = String(this.config.get('PUBLIC_BASE_URL') ?? '').replace(/\/$/, '');
    return `${base}/cita/${token}`;
  }
}
