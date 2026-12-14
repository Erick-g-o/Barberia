import { Body, Controller, Get, Ip, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { CurrentUser, Roles, type AuthUser } from '../../common/decorators.js';
import { CreateServiceDto, UpdateServiceDto } from './services.dto.js';
import { ServicesService } from './services.service.js';

@Controller('services')
@Roles('ADMIN')
export class ServicesController {
  constructor(private readonly services: ServicesService) {}

  @Get()
  list() {
    return this.services.list();
  }

  @Post()
  create(@Body() dto: CreateServiceDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.services.create(dto, user.userId, ip);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateServiceDto,
    @CurrentUser() user: AuthUser,
    @Ip() ip: string,
  ) {
    return this.services.update(id, dto, user.userId, ip);
  }
}
