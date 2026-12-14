import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Ip,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser, Roles, type AuthUser } from '../../common/decorators.js';
import { AgendaQueryDto, CreateTimeBlockDto, UpdateScheduleDto } from './availability.dto.js';
import { AvailabilityService } from './availability.service.js';

/**
 * Rutas `/me/*`: el barbero SIEMPRE opera sobre su propia agenda (el id sale del token, nunca del cliente).
 * Rutas `/barbers/:barberId/*`: solo el administrador, sobre cualquier barbero.
 */
@Controller()
export class AvailabilityController {
  constructor(private readonly availability: AvailabilityService) {}

  private own(user: AuthUser): string {
    if (!user.barberId) throw new ForbiddenException();
    return user.barberId;
  }

  // ----- Barbero (propia agenda)
  @Get('me/schedule') @Roles('BARBER')
  mySchedule(@CurrentUser() u: AuthUser) {
    return this.availability.getSchedule(this.own(u));
  }

  @Put('me/schedule') @Roles('BARBER')
  updateMySchedule(@CurrentUser() u: AuthUser, @Body() dto: UpdateScheduleDto, @Ip() ip: string) {
    return this.availability.replaceSchedule(this.own(u), dto.days, u.userId, dto.reason, ip);
  }

  @Get('me/time-blocks') @Roles('BARBER')
  myBlocks(@CurrentUser() u: AuthUser) {
    return this.availability.listBlocks(this.own(u));
  }

  @Post('me/time-blocks') @Roles('BARBER')
  createMyBlock(@CurrentUser() u: AuthUser, @Body() dto: CreateTimeBlockDto, @Ip() ip: string) {
    return this.availability.createBlock(this.own(u), dto, u.userId, ip);
  }

  @Delete('me/time-blocks/:id') @Roles('BARBER') @HttpCode(204)
  deleteMyBlock(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Ip() ip: string) {
    return this.availability.deleteBlock(this.own(u), id, u.userId, ip);
  }

  @Get('me/agenda') @Roles('BARBER')
  myAgenda(@CurrentUser() u: AuthUser, @Query() q: AgendaQueryDto) {
    return this.availability.getAgenda(this.own(u), q.from, q.to);
  }

  // ----- Administrador (cualquier barbero)
  @Get('barbers/:barberId/schedule') @Roles('ADMIN')
  schedule(@Param('barberId', ParseUUIDPipe) id: string) {
    return this.availability.getSchedule(id);
  }

  @Put('barbers/:barberId/schedule') @Roles('ADMIN')
  updateSchedule(
    @Param('barberId', ParseUUIDPipe) id: string,
    @CurrentUser() u: AuthUser,
    @Body() dto: UpdateScheduleDto,
    @Ip() ip: string,
  ) {
    return this.availability.replaceSchedule(id, dto.days, u.userId, dto.reason, ip);
  }

  @Get('barbers/:barberId/time-blocks') @Roles('ADMIN')
  blocks(@Param('barberId', ParseUUIDPipe) id: string) {
    return this.availability.listBlocks(id);
  }

  @Post('barbers/:barberId/time-blocks') @Roles('ADMIN')
  createBlock(
    @Param('barberId', ParseUUIDPipe) id: string,
    @CurrentUser() u: AuthUser,
    @Body() dto: CreateTimeBlockDto,
    @Ip() ip: string,
  ) {
    return this.availability.createBlock(id, dto, u.userId, ip);
  }

  @Delete('barbers/:barberId/time-blocks/:id') @Roles('ADMIN') @HttpCode(204)
  deleteBlock(
    @Param('barberId', ParseUUIDPipe) barberId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() u: AuthUser,
    @Ip() ip: string,
  ) {
    return this.availability.deleteBlock(barberId, id, u.userId, ip);
  }

  @Get('barbers/:barberId/agenda') @Roles('ADMIN')
  agenda(@Param('barberId', ParseUUIDPipe) id: string, @Query() q: AgendaQueryDto) {
    return this.availability.getAgenda(id, q.from, q.to);
  }
}
