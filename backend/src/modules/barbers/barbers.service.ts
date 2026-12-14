import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { PrismaService } from '../../prisma/prisma.module.js';
import { AuditService } from '../audit/audit.service.js';
import { SettingsService } from '../settings/settings.service.js';
import type { CreateBarberDto, UpdateBarberDto } from './barbers.dto.js';

const ADMIN_SELECT = {
  id: true,
  displayName: true,
  phone: true,
  photoUrl: true,
  isActive: true,
  createdAt: true,
  user: { select: { id: true, email: true } },
} as const;

@Injectable()
export class BarbersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
  ) {}

  list() {
    return this.prisma.barber.findMany({ select: ADMIN_SELECT, orderBy: { displayName: 'asc' } });
  }

  /** Datos mínimos para la página pública: nunca expone teléfono ni correo. */
  listPublic() {
    return this.prisma.barber.findMany({
      where: { isActive: true },
      select: { id: true, displayName: true, photoUrl: true },
      orderBy: { displayName: 'asc' },
    });
  }

  async get(id: string) {
    const barber = await this.prisma.barber.findUnique({ where: { id }, select: ADMIN_SELECT });
    if (!barber) throw new NotFoundException('Barbero no encontrado');
    return barber;
  }

  async create(dto: CreateBarberDto, actorUserId: string, ip?: string) {
    const email = dto.email.trim().toLowerCase();
    const passwordHash = await argon2.hash(dto.password);
    const shop = await this.settings.get();
    return this.prisma.$transaction(async (tx) => {
      if (await tx.user.findUnique({ where: { email } })) {
        throw new ConflictException({ code: 'EMAIL_IN_USE', message: 'El correo ya está registrado' });
      }
      const barber = await tx.barber.create({
        data: {
          displayName: dto.displayName,
          phone: dto.phone,
          photoUrl: dto.photoUrl,
          user: { create: { email, passwordHash, role: 'BARBER' } },
          // Jornada inicial: todo el horario general, lunes a sábado (el domingo queda libre; el barbero o el admin lo ajustan).
          workingSchedules: {
            create: Array.from({ length: 7 }, (_, weekday) => ({
              weekday,
              startTime: shop.openTime,
              endTime: shop.closeTime,
              isWorking: weekday !== 0,
            })),
          },
        },
        select: ADMIN_SELECT,
      });
      await this.audit.log(tx, {
        actorUserId,
        action: 'BARBER_CREATE',
        entityType: 'Barber',
        entityId: barber.id,
        barberId: barber.id,
        reason: 'Alta de barbero',
        after: barber,
        ip,
      });
      return barber;
    });
  }

  async update(id: string, dto: UpdateBarberDto, actorUserId: string, ip?: string) {
    if (dto.isActive === false && !dto.reason) {
      throw new BadRequestException({ code: 'REASON_REQUIRED', message: 'Debe indicar el motivo para desactivar al barbero' });
    }
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.barber.findUnique({ where: { id }, select: ADMIN_SELECT });
      if (!before) throw new NotFoundException('Barbero no encontrado');

      if (dto.isActive === false && before.isActive) {
        const pending = await tx.appointment.count({
          where: { barberId: id, status: 'CONFIRMED', endsAt: { gt: new Date() } },
        });
        if (pending > 0) {
          throw new ConflictException({
            code: 'HAS_PENDING_APPOINTMENTS',
            message: `El barbero tiene ${pending} cita(s) pendiente(s). Cancélelas o reprográmelas antes de desactivarlo`,
          });
        }
      }
      const after = await tx.barber.update({
        where: { id },
        data: {
          displayName: dto.displayName,
          phone: dto.phone,
          photoUrl: dto.photoUrl,
          isActive: dto.isActive,
        },
        select: ADMIN_SELECT,
      });
      if (dto.isActive === false) {
        await tx.refreshToken.updateMany({
          where: { userId: before.user.id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      await this.audit.log(tx, {
        actorUserId,
        action: 'BARBER_UPDATE',
        entityType: 'Barber',
        entityId: id,
        barberId: id,
        reason: dto.reason ?? 'Actualización de datos del barbero',
        before,
        after,
        ip,
      });
      return after;
    });
  }
}
