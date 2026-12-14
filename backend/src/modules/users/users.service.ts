import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { PrismaService } from '../../prisma/prisma.module.js';
import { AuditService } from '../audit/audit.service.js';
import type { CreateAdminDto, ResetPasswordDto, SetUserActiveDto } from './users.dto.js';

const SAFE_SELECT = {
  id: true,
  email: true,
  role: true,
  isActive: true,
  lastLoginAt: true,
  createdAt: true,
} as const;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  list() {
    return this.prisma.user.findMany({ select: SAFE_SELECT, orderBy: { createdAt: 'asc' } });
  }

  async createAdmin(dto: CreateAdminDto, actorUserId: string, ip?: string) {
    const email = dto.email.trim().toLowerCase();
    const passwordHash = await argon2.hash(dto.password);
    return this.prisma.$transaction(async (tx) => {
      if (await tx.user.findUnique({ where: { email } })) {
        throw new ConflictException({ code: 'EMAIL_IN_USE', message: 'El correo ya está registrado' });
      }
      const user = await tx.user.create({ data: { email, passwordHash, role: 'ADMIN' }, select: SAFE_SELECT });
      await this.audit.log(tx, {
        actorUserId,
        action: 'USER_CREATE',
        entityType: 'User',
        entityId: user.id,
        reason: 'Alta de administrador',
        after: user,
        ip,
      });
      return user;
    });
  }

  async setActive(id: string, dto: SetUserActiveDto, actor: { userId: string }, ip?: string) {
    if (id === actor.userId && !dto.isActive) {
      throw new ConflictException({ code: 'SELF_DEACTIVATION', message: 'No puede desactivar su propia cuenta' });
    }
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.user.findUnique({ where: { id }, select: SAFE_SELECT });
      if (!before) throw new NotFoundException('Usuario no encontrado');
      const after = await tx.user.update({ where: { id }, data: { isActive: dto.isActive }, select: SAFE_SELECT });
      if (!dto.isActive) {
        await tx.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      }
      await this.audit.log(tx, {
        actorUserId: actor.userId,
        action: dto.isActive ? 'USER_ACTIVATE' : 'USER_DEACTIVATE',
        entityType: 'User',
        entityId: id,
        reason: dto.reason,
        before,
        after,
        ip,
      });
      return after;
    });
  }

  async resetPassword(id: string, dto: ResetPasswordDto, actorUserId: string, ip?: string): Promise<void> {
    const passwordHash = await argon2.hash(dto.newPassword);
    await this.prisma.$transaction(async (tx) => {
      if (!(await tx.user.findUnique({ where: { id }, select: { id: true } }))) {
        throw new NotFoundException('Usuario no encontrado');
      }
      await tx.user.update({ where: { id }, data: { passwordHash } });
      await tx.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      await this.audit.log(tx, {
        actorUserId,
        action: 'USER_PASSWORD_RESET',
        entityType: 'User',
        entityId: id,
        reason: dto.reason,
        ip,
      });
    });
  }
}
