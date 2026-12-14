import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Ip,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser, Roles, type AuthUser } from '../../common/decorators.js';
import {
  CancelDto,
  ChangeStatusDto,
  CreateStaffAppointmentDto,
  ListAppointmentsQueryDto,
  RescheduleDto,
} from './appointments.dto.js';
import { AppointmentsService } from './appointments.service.js';

/** Panel interno: el administrador ve todo; el barbero solo sus propias citas. */
@Controller('appointments')
@Roles('ADMIN', 'BARBER')
export class AppointmentsController {
  constructor(private readonly appointments: AppointmentsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: ListAppointmentsQueryDto) {
    return this.appointments.list(user, q);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.appointments.getOne(id, user);
  }

  @Post()
  async create(@Body() dto: CreateStaffAppointmentDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    let barberId = dto.barberId;
    if (user.role === 'BARBER') {
      if (!user.barberId || (barberId && barberId !== user.barberId)) {
        throw new ForbiddenException('Solo puede agendar citas en su propia agenda');
      }
      barberId = user.barberId;
    }
    if (!barberId) throw new BadRequestException({ code: 'BARBER_REQUIRED', message: 'Indique el barbero' });
    const { appointment } = await this.appointments.createBooking({
      client: dto.client,
      serviceId: dto.serviceId,
      barberId,
      startsAt: new Date(dto.startsAt),
      source: 'STAFF',
      actorUserId: user.userId,
      ip,
    });
    return appointment;
  }

  @Patch(':id')
  reschedule(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RescheduleDto,
    @CurrentUser() user: AuthUser,
    @Ip() ip: string,
  ) {
    return this.appointments.reschedule(id, { ...dto, startsAt: new Date(dto.startsAt) }, user, ip);
  }

  @Post(':id/cancel')
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelDto,
    @CurrentUser() user: AuthUser,
    @Ip() ip: string,
  ) {
    return this.appointments.cancel(id, dto.reason, user, ip);
  }

  @Post(':id/status')
  status(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeStatusDto,
    @CurrentUser() user: AuthUser,
    @Ip() ip: string,
  ) {
    return this.appointments.changeStatus(id, dto.status, dto.reason, user, ip);
  }
}
