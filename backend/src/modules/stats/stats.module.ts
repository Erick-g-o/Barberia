import { BadRequestException, Controller, Get, Injectable, Module, Query } from '@nestjs/common';
import { IsOptional, Matches } from 'class-validator';
import { Roles } from '../../common/decorators.js';
import { addDays, isValidDate, localToUtc, todayLocal } from '../../common/time.util.js';
import { PrismaService } from '../../prisma/prisma.module.js';

export class StatsQueryDto {
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) from?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) to?: string;
}

@Injectable()
export class StatsService {
  constructor(private readonly prisma: PrismaService) {}

  async getSummary(q: StatsQueryDto) {
    const today = todayLocal();
    const from = q.from ?? addDays(today, -30);
    const to = q.to ?? addDays(today, 30);
    if (!isValidDate(from) || !isValidDate(to) || from > to) {
      throw new BadRequestException({ code: 'INVALID_RANGE', message: 'Rango de fechas no válido' });
    }

    const startUtc = localToUtc(from, 0);
    const endUtc = localToUtc(addDays(to, 1), 0);

    const [appointments, barbers, totalClients] = await Promise.all([
      this.prisma.appointment.findMany({
        where: { startsAt: { gte: startUtc, lt: endUtc } },
        select: {
          status: true,
          barberId: true,
          durationSnapshot: true,
          service: { select: { id: true, name: true } },
        },
      }),
      this.prisma.barber.findMany({
        select: { id: true, displayName: true, isActive: true },
        orderBy: { displayName: 'asc' },
      }),
      this.prisma.client.count({ where: { anonymizedAt: null } }),
    ]);

    const totals = {
      total: appointments.length,
      confirmed: 0,
      completed: 0,
      cancelled: 0,
      noShow: 0,
      bookedMinutes: 0,
    };

    const byBarberMap = new Map<
      string,
      {
        barberId: string;
        displayName: string;
        isActive: boolean;
        confirmed: number;
        completed: number;
        cancelled: number;
        bookedMinutes: number;
      }
    >();
    for (const b of barbers) {
      byBarberMap.set(b.id, {
        barberId: b.id,
        displayName: b.displayName,
        isActive: b.isActive,
        confirmed: 0,
        completed: 0,
        cancelled: 0,
        bookedMinutes: 0,
      });
    }

    const byServiceMap = new Map<string, { serviceId: string; name: string; count: number }>();

    for (const a of appointments) {
      const bEntry = byBarberMap.get(a.barberId);
      if (a.status === 'CONFIRMED') {
        totals.confirmed++;
        totals.bookedMinutes += a.durationSnapshot;
        if (bEntry) {
          bEntry.confirmed++;
          bEntry.bookedMinutes += a.durationSnapshot;
        }
      } else if (a.status === 'COMPLETED') {
        totals.completed++;
        totals.bookedMinutes += a.durationSnapshot;
        if (bEntry) {
          bEntry.completed++;
          bEntry.bookedMinutes += a.durationSnapshot;
        }
      } else if (a.status === 'CANCELLED') {
        totals.cancelled++;
        if (bEntry) bEntry.cancelled++;
      } else if (a.status === 'NO_SHOW') {
        totals.noShow++;
      }

      if (a.status !== 'CANCELLED') {
        const prev = byServiceMap.get(a.service.id) ?? {
          serviceId: a.service.id,
          name: a.service.name,
          count: 0,
        };
        prev.count++;
        byServiceMap.set(a.service.id, prev);
      }
    }

    return {
      from,
      to,
      totalClients,
      totals,
      byBarber: [...byBarberMap.values()],
      byService: [...byServiceMap.values()].sort((x, y) => y.count - x.count),
    };
  }
}

@Controller('stats')
@Roles('ADMIN')
export class StatsController {
  constructor(private readonly stats: StatsService) {}

  @Get()
  summary(@Query() q: StatsQueryDto) {
    return this.stats.getSummary(q);
  }
}

@Module({
  controllers: [StatsController],
  providers: [StatsService],
})
export class StatsModule {}
