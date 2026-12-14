import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  evaluateSlot,
  fitsSchedule,
  listFreeSlots,
  type DayContext,
  type DaySchedule,
  type SlotRejection,
} from '../../common/slot-rules.js';
import {
  addDays,
  isValidDate,
  isValidHm,
  localToUtc,
  parseHm,
  todayLocal,
  utcToLocal,
  weekdayOf,
  formatHm,
} from '../../common/time.util.js';
import { isExclusionViolation } from '../../common/db-errors.js';
import { TX_OPTIONS, type DbClient } from '../../prisma/db.types.js';
import { PrismaService } from '../../prisma/prisma.module.js';
import { AuditService } from '../audit/audit.service.js';
import { SettingsService, toShopRules } from '../settings/settings.service.js';
import type { CreateTimeBlockDto, ScheduleDayDto } from './availability.dto.js';

const REJECTION_MESSAGES: Record<SlotRejection, [number, string]> = {
  INVALID_SLOT: [400, 'El horario no es válido (debe coincidir con la rejilla de horarios)'],
  NOT_WORKING: [409, 'El barbero no trabaja ese día'],
  OUTSIDE_HOURS: [409, 'El horario está fuera de la jornada del barbero o del local'],
  BREAK: [409, 'El horario coincide con un descanso del barbero'],
  TOO_SOON: [409, 'El horario ya no se puede reservar (muy próximo o ya pasó)'],
  TOO_FAR: [409, 'El horario está más lejos de lo permitido para reservar'],
  BLOCKED: [409, 'El barbero no está disponible en ese horario'],
  SLOT_TAKEN: [409, 'El horario ya fue reservado por otra persona'],
};

export function rejectionToError(code: SlotRejection): BadRequestException | ConflictException {
  const [status, message] = REJECTION_MESSAGES[code];
  const body = { code, message };
  return status === 400 ? new BadRequestException(body) : new ConflictException(body);
}

@Injectable()
export class AvailabilityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Bloquea la fila del barbero hasta el final de la transacción: serializa reservas, bloqueos y
   * reprogramaciones del mismo barbero. La restricción de exclusión de PostgreSQL es la red de seguridad final.
   */
  async lockBarber(tx: DbClient, barberId: string, requireActive = true): Promise<void> {
    const rows = await tx.$queryRaw<{ id: string; isActive: boolean }[]>`
      SELECT id, "isActive" FROM "Barber" WHERE id = ${barberId}::uuid FOR UPDATE`;
    if (rows.length === 0 || (requireActive && !rows[0].isActive)) {
      throw new NotFoundException({ code: 'BARBER_NOT_FOUND', message: 'Barbero no disponible' });
    }
  }

  private toDaySchedule(row: {
    isWorking: boolean;
    startTime: string;
    endTime: string;
    breakStart: string | null;
    breakEnd: string | null;
  }): DaySchedule {
    return {
      isWorking: row.isWorking,
      startMin: parseHm(row.startTime),
      endMin: parseHm(row.endTime),
      breakStartMin: row.breakStart ? parseHm(row.breakStart) : null,
      breakEndMin: row.breakEnd ? parseHm(row.breakEnd) : null,
    };
  }

  private async loadDayContext(
    db: DbClient,
    barberId: string,
    date: string,
    excludeAppointmentId?: string,
  ): Promise<DayContext> {
    const dayStart = localToUtc(date, 0);
    const dayEnd = localToUtc(date, 1440);
    const [shop, scheduleRow, blocks, appointments] = await Promise.all([
      this.settings.get(db),
      db.workingSchedule.findUnique({ where: { barberId_weekday: { barberId, weekday: weekdayOf(date) } } }),
      db.timeBlock.findMany({
        where: { barberId, startsAt: { lt: dayEnd }, endsAt: { gt: dayStart } },
        select: { startsAt: true, endsAt: true },
      }),
      db.appointment.findMany({
        where: {
          barberId,
          status: 'CONFIRMED',
          startsAt: { lt: dayEnd },
          endsAt: { gt: dayStart },
          ...(excludeAppointmentId && { id: { not: excludeAppointmentId } }),
        },
        select: { startsAt: true, endsAt: true },
      }),
    ]);
    return {
      date,
      shop: toShopRules(shop),
      schedule: scheduleRow ? this.toDaySchedule(scheduleRow) : null,
      blocks,
      appointments,
      now: new Date(),
    };
  }

  /** Horarios libres de un barbero en una fecha local (YYYY-MM-DD). */
  async getDaySlots(barberId: string, durationMin: number, date: string): Promise<Date[]> {
    const ctx = await this.loadDayContext(this.prisma, barberId, date);
    return listFreeSlots(ctx, durationMin);
  }

  /** Primer día (hasta `lookAheadDays` después de `fromDate`) con horarios libres, o null. */
  async findNextAvailableDate(
    barberId: string,
    durationMin: number,
    fromDate: string,
    lookAheadDays = 14,
  ): Promise<string | null> {
    for (let i = 1; i <= lookAheadDays; i++) {
      const date = addDays(fromDate, i);
      if ((await this.getDaySlots(barberId, durationMin, date)).length > 0) return date;
    }
    return null;
  }

  /**
   * Valida definitivamente que [start, end) se pueda reservar. Debe llamarse DENTRO de una transacción
   * que ya tenga bloqueado al barbero (`lockBarber`), para que la validación y la inserción sean atómicas.
   */
  async assertBookable(
    tx: DbClient,
    barberId: string,
    start: Date,
    end: Date,
    opts: { staff?: boolean; excludeAppointmentId?: string } = {},
  ): Promise<void> {
    const date = utcToLocal(start).date;
    const ctx = await this.loadDayContext(tx, barberId, date, opts.excludeAppointmentId);
    const rejection = evaluateSlot(ctx, start, end, opts.staff ?? false);
    if (rejection) throw rejectionToError(rejection);
  }

  // ---------------------------------------------------------------- Jornada semanal

  async getSchedule(barberId: string) {
    const rows = await this.prisma.workingSchedule.findMany({
      where: { barberId },
      orderBy: { weekday: 'asc' },
    });
    return rows;
  }

  async replaceSchedule(
    barberId: string,
    days: ScheduleDayDto[],
    actorUserId: string,
    reason: string | undefined,
    ip?: string,
  ) {
    const shop = await this.settings.get();
    const rules = toShopRules(shop);

    const seen = new Set<number>();
    for (const d of days) {
      if (seen.has(d.weekday)) {
        throw new BadRequestException({ code: 'DUPLICATE_WEEKDAY', message: 'Hay días repetidos en la jornada' });
      }
      seen.add(d.weekday);
      const err = this.validateDay(d, rules.openMin, rules.closeMin);
      if (err) throw new BadRequestException({ code: 'INVALID_SCHEDULE', message: err });
    }

    return this.prisma.$transaction(async (tx) => {
      await this.lockBarber(tx, barberId, false);
      const before = await tx.workingSchedule.findMany({ where: { barberId }, orderBy: { weekday: 'asc' } });

      // Jornada resultante = existente + cambios; todas las citas futuras deben seguir cabiendo en ella.
      const merged = new Map<number, DaySchedule>();
      for (const r of before) merged.set(r.weekday, this.toDaySchedule(r));
      for (const d of days) {
        merged.set(d.weekday, {
          isWorking: d.isWorking,
          startMin: parseHm(d.startTime),
          endMin: parseHm(d.endTime),
          breakStartMin: d.breakStart ? parseHm(d.breakStart) : null,
          breakEndMin: d.breakEnd ? parseHm(d.breakEnd) : null,
        });
      }
      const future = await tx.appointment.findMany({
        where: { barberId, status: 'CONFIRMED', endsAt: { gt: new Date() } },
        select: { id: true, startsAt: true, endsAt: true },
      });
      const conflicts = future.filter((a) => {
        const s = utcToLocal(a.startsAt);
        const e = utcToLocal(a.endsAt);
        return fitsSchedule(rules, merged.get(s.weekday) ?? null, s.minutes, e.minutes) !== null;
      });
      if (conflicts.length > 0) {
        throw new ConflictException({
          code: 'SCHEDULE_CONFLICT',
          message: 'La nueva jornada deja fuera citas ya reservadas. Resuélvalas primero',
          details: conflicts.map((c) => ({ appointmentId: c.id, startsAt: c.startsAt, endsAt: c.endsAt })),
        });
      }

      for (const d of days) {
        const data = {
          isWorking: d.isWorking,
          startTime: d.startTime,
          endTime: d.endTime,
          breakStart: d.breakStart ?? null,
          breakEnd: d.breakEnd ?? null,
        };
        await tx.workingSchedule.upsert({
          where: { barberId_weekday: { barberId, weekday: d.weekday } },
          update: data,
          create: { barberId, weekday: d.weekday, ...data },
        });
      }
      const after = await tx.workingSchedule.findMany({ where: { barberId }, orderBy: { weekday: 'asc' } });
      await this.audit.log(tx, {
        actorUserId,
        action: 'SCHEDULE_UPDATE',
        entityType: 'WorkingSchedule',
        entityId: barberId,
        barberId,
        reason: reason ?? 'Actualización de jornada semanal',
        before,
        after,
        ip,
      });
      return after;
    });
  }

  private validateDay(d: ScheduleDayDto, openMin: number, closeMin: number): string | null {
    if (!isValidHm(d.startTime) || !isValidHm(d.endTime)) return 'Hora inválida';
    const start = parseHm(d.startTime);
    const end = parseHm(d.endTime);
    if (start >= end) return 'La hora de inicio debe ser anterior a la de fin';
    if (d.isWorking && (start < openMin || end > closeMin)) {
      return `La jornada debe estar dentro del horario general (${formatHm(openMin)} a ${formatHm(closeMin)})`;
    }
    const hasBreak = !!d.breakStart || !!d.breakEnd;
    if (hasBreak) {
      if (!d.breakStart || !d.breakEnd) return 'El descanso necesita hora de inicio y de fin';
      const bs = parseHm(d.breakStart);
      const be = parseHm(d.breakEnd);
      if (bs >= be || bs < start || be > end) return 'El descanso debe estar dentro de la jornada del día';
    }
    return null;
  }

  // ---------------------------------------------------------------- Bloqueos

  listBlocks(barberId: string) {
    return this.prisma.timeBlock.findMany({
      where: { barberId, endsAt: { gt: new Date() } },
      orderBy: { startsAt: 'asc' },
    });
  }

  async createBlock(barberId: string, dto: CreateTimeBlockDto, actorUserId: string, ip?: string) {
    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);
    if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) || endsAt <= startsAt) {
      throw new BadRequestException({ code: 'INVALID_RANGE', message: 'El rango de fechas no es válido' });
    }
    if (endsAt.getTime() - startsAt.getTime() > 366 * 24 * 3_600_000) {
      throw new BadRequestException({ code: 'INVALID_RANGE', message: 'El bloqueo no puede superar un año' });
    }
    if (endsAt <= new Date()) {
      throw new BadRequestException({ code: 'INVALID_RANGE', message: 'El bloqueo debe terminar en el futuro' });
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockBarber(tx, barberId);
        // No se puede bloquear encima de una cita: primero hay que resolver el conflicto (cancelar/reprogramar con motivo).
        const conflicts = await tx.appointment.findMany({
          where: { barberId, status: 'CONFIRMED', startsAt: { lt: endsAt }, endsAt: { gt: startsAt } },
          select: { id: true, startsAt: true, endsAt: true, client: { select: { firstName: true, lastName: true } } },
          orderBy: { startsAt: 'asc' },
        });
        if (conflicts.length > 0) {
          throw new ConflictException({
            code: 'BLOCK_CONFLICT',
            message: 'El bloqueo coincide con citas existentes. Cancélelas o reprográmelas primero',
            details: conflicts,
          });
        }
        const block = await tx.timeBlock.create({
          data: { barberId, type: dto.type, startsAt, endsAt, reason: dto.reason },
        });
        await this.audit.log(tx, {
          actorUserId,
          action: 'TIMEBLOCK_CREATE',
          entityType: 'TimeBlock',
          entityId: block.id,
          barberId,
          reason: dto.reason,
          after: block,
          ip,
        });
        return block;
      }, TX_OPTIONS);
    } catch (e) {
      if (isExclusionViolation(e)) {
        throw new ConflictException({ code: 'BLOCK_OVERLAP', message: 'Ya existe un bloqueo en ese rango' });
      }
      throw e;
    }
  }

  async deleteBlock(barberId: string, blockId: string, actorUserId: string, ip?: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      // El filtro por barberId impide borrar bloqueos de otro barbero (IDOR).
      const block = await tx.timeBlock.findFirst({ where: { id: blockId, barberId } });
      if (!block) throw new NotFoundException('Bloqueo no encontrado');
      await tx.timeBlock.delete({ where: { id: blockId } });
      await this.audit.log(tx, {
        actorUserId,
        action: 'TIMEBLOCK_DELETE',
        entityType: 'TimeBlock',
        entityId: blockId,
        barberId,
        reason: 'Bloqueo eliminado',
        before: block,
        ip,
      });
    });
  }

  // ---------------------------------------------------------------- Agenda

  async getAgenda(barberId: string, from: string, to: string) {
    if (!isValidDate(from) || !isValidDate(to) || from > to) {
      throw new BadRequestException({ code: 'INVALID_RANGE', message: 'Rango de fechas no válido' });
    }
    if (addDays(from, 62) < to) {
      throw new BadRequestException({ code: 'INVALID_RANGE', message: 'El rango máximo es de 62 días' });
    }
    const start = localToUtc(from, 0);
    const end = localToUtc(addDays(to, 1), 0);
    const [appointments, blocks, schedule] = await Promise.all([
      this.prisma.appointment.findMany({
        where: { barberId, status: { not: 'CANCELLED' }, startsAt: { lt: end }, endsAt: { gt: start } },
        orderBy: { startsAt: 'asc' },
        include: {
          client: { select: { id: true, firstName: true, lastName: true, phone: true } },
          service: { select: { name: true } },
        },
      }),
      this.prisma.timeBlock.findMany({
        where: { barberId, startsAt: { lt: end }, endsAt: { gt: start } },
        orderBy: { startsAt: 'asc' },
      }),
      this.getSchedule(barberId),
    ]);
    return { from, to, schedule, appointments, blocks, today: todayLocal() };
  }
}
