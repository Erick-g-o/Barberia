import { Body, Controller, Get, HttpCode, Ip, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { CurrentUser, Roles, type AuthUser } from '../../common/decorators.js';
import { CreateAdminDto, ResetPasswordDto, SetUserActiveDto } from './users.dto.js';
import { UsersService } from './users.service.js';

@Controller('users')
@Roles('ADMIN')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list() {
    return this.users.list();
  }

  @Post()
  create(@Body() dto: CreateAdminDto, @CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.users.createAdmin(dto, user.userId, ip);
  }

  @Patch(':id/active')
  setActive(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetUserActiveDto,
    @CurrentUser() user: AuthUser,
    @Ip() ip: string,
  ) {
    return this.users.setActive(id, dto, user, ip);
  }

  @Post(':id/reset-password')
  @HttpCode(204)
  resetPassword(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResetPasswordDto,
    @CurrentUser() user: AuthUser,
    @Ip() ip: string,
  ) {
    return this.users.resetPassword(id, dto, user.userId, ip);
  }
}
