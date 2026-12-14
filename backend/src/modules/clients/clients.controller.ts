import { Body, Controller, Get, Ip, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ForbiddenException } from '@nestjs/common';
import { CurrentUser, Roles, type AuthUser } from '../../common/decorators.js';
import { AnonymizeClientDto, ClientListQueryDto, UpdateClientDto } from './clients.dto.js';
import { ClientsService } from './clients.service.js';

@Controller()
export class ClientsController {
  constructor(private readonly clients: ClientsService) {}

  @Get('clients')
  @Roles('ADMIN')
  list(@Query() q: ClientListQueryDto) {
    return this.clients.list(q);
  }

  @Get('clients/:id')
  @Roles('ADMIN')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.clients.get(id);
  }

  @Patch('clients/:id')
  @Roles('ADMIN')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateClientDto,
    @CurrentUser() user: AuthUser,
    @Ip() ip: string,
  ) {
    return this.clients.update(id, dto, user.userId, ip);
  }

  @Post('clients/:id/anonymize')
  @Roles('ADMIN')
  anonymize(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AnonymizeClientDto,
    @CurrentUser() user: AuthUser,
    @Ip() ip: string,
  ) {
    return this.clients.anonymize(id, dto, user.userId, ip);
  }

  @Get('me/clients/:id')
  @Roles('BARBER')
  getMine(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    if (!user.barberId) throw new ForbiddenException();
    return this.clients.getForBarber(id, user.barberId);
  }
}
