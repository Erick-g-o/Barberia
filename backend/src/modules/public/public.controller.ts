import { BadRequestException, Body, Controller, Get, HttpCode, Ip, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { PUBLIC_TOKEN_REGEX } from '../../common/crypto.util.js';
import { Public } from '../../common/decorators.js';
import { formatHm, isValidDate, todayLocal, utcToLocal } from '../../common/time.util.js';
import { PrismaService } from '../../prisma/prisma.module.js';
import { AppointmentsService } from '../appointments/appointments.service.js';
import { CreatePublicAppointmentDto } from '../appointments/appointments.dto.js';
import { AvailabilityService } from '../availability/availability.service.js';
import { BarbersService } from '../barbers/barbers.service.js';
import { ServicesService } from '../services/services.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { PublicAvailabilityQueryDto } from './public.dto.js';

/** Superficie pública (reserva por QR, sin cuenta). Todo lo que se devuelve aquí es visible para cualquiera. */
@Public()
@Controller('public')
export class PublicController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly services: ServicesService,
    private readonly barbers: BarbersService,
    private readonly availability: AvailabilityService,
    private readonly appointments: AppointmentsService,
    private readonly settings: SettingsService,
  ) {}

  @Get('settings')
  async shop() {
    const s = await this.settings.get();
    return {
      openTime: s.openTime,
      closeTime: s.closeTime,
      slotStepMinutes: s.slotStepMinutes,
      maxAdvanceDays: s.maxAdvanceDays,
      timezone: s.timezone,
    };
  }

  @Get('services')
  listServices() {
    return this.services.listPublic();
  }

  @Get('barbers')
  listBarbers() {
    return this.barbers.listPublic();
  }

  /**
   * Los cinco barberos con sus horarios libres. Si alguno no tiene cupo ese día,
   * se sugiere su próxima fecha disponible. Nunca se asigna barbero automáticamente.
   */
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Get('availability')
  async availabilityByDate(@Query() q: PublicAvailabilityQueryDto) {
    if (!isValidDate(q.date)) throw new BadRequestException({ code: 'INVALID_DATE', message: 'Fecha no válida' });
    if (q.date < todayLocal()) throw new BadRequestException({ code: 'DATE_IN_PAST', message: 'La fecha ya pasó' });

    const service = await this.prisma.service.findFirst({ where: { id: q.serviceId, isActive: true } });
    if (!service) throw new NotFoundException({ code: 'SERVICE_NOT_FOUND', message: 'Servicio no disponible' });

    const barbers = await this.barbers.listPublic();
    const result = await Promise.all(
      barbers.map(async (b) => {
        const slots = await this.availability.getDaySlots(b.id, service.durationMinutes, q.date);
        const nextAvailableDate =
          slots.length === 0
            ? await this.availability.findNextAvailableDate(b.id, service.durationMinutes, q.date)
            : null;
        return {
          barberId: b.id,
          displayName: b.displayName,
          photoUrl: b.photoUrl,
          slots: slots.map((s) => ({ startsAt: s.toISOString(), label: formatHm(utcToLocal(s).minutes) })),
          nextAvailableDate,
        };
      }),
    );
    return {
      date: q.date,
      service: { id: service.id, name: service.name, durationMinutes: service.durationMinutes },
      barbers: result,
    };
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('appointments')
  async create(@Body() dto: CreatePublicAppointmentDto, @Ip() ip: string) {
    const { appointment, token } = await this.appointments.createBooking({
      client: dto.client,
      serviceId: dto.serviceId,
      barberId: dto.barberId,
      startsAt: new Date(dto.startsAt),
      source: 'PUBLIC',
      actorUserId: null,
      ip,
    });
    return {
      token,
      confirmationUrl: this.appointments.publicConfirmationUrl(token),
      appointment: {
        status: appointment.status,
        startsAt: appointment.startsAt,
        endsAt: appointment.endsAt,
        service: appointment.service.name,
        barber: appointment.barber.displayName,
      },
    };
  }

  private validToken(token: string): string {
    if (!PUBLIC_TOKEN_REGEX.test(token)) throw new NotFoundException('Cita no encontrada');
    return token;
  }

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get('appointments/:token')
  get(@Param('token') token: string) {
    return this.appointments.getPublic(this.validToken(token));
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('appointments/:token/cancel')
  @HttpCode(200)
  cancel(@Param('token') token: string, @Ip() ip: string) {
    return this.appointments.cancelPublic(this.validToken(token), ip);
  }
}
