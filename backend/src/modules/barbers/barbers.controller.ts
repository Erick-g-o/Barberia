import { Body, Controller, Get, Ip, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { CurrentUser, Roles, type AuthUser } from '../../common/decorators.js';
import { CreateBarberDto, UpdateBarberDto } from './barbers.dto.js';
import { BarbersService } from './barbers.service.js';

@Controller('barbers')
@Roles('ADMIN')
export class BarbersController {
  constructor(private readonly barbers: BarbersService) {}

  @Get()
  list() {
    return this.barbers.list();
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.barbers.get(id);
  }

  @Post()
  create(@Body() dto: CreateBarberDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.barbers.create(dto, user.userId, ip);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBarberDto,
    @CurrentUser() user: AuthUser,
    @Ip() ip: string,
  ) {
    return this.barbers.update(id, dto, user.userId, ip);
  }
}
