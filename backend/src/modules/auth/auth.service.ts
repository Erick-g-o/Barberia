import { Injectable, OnModuleInit, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { hmacHex } from '../../common/crypto.util.js';
import { PrismaService } from '../../prisma/prisma.module.js';
import { AuditService } from '../audit/audit.service.js';

export interface SessionUser {
  id: string;
  email: string;
  role: 'ADMIN' | 'BARBER';
  barberId: string | null;
  displayName: string | null;
}

@Injectable()
export class AuthService implements OnModuleInit {
  /** Hash falso para igualar el tiempo de respuesta cuando el correo no existe (evita enumeración de usuarios). */
  private dummyHash = '';

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  async onModuleInit(): Promise<void> {
    this.dummyHash = await argon2.hash(randomBytes(16).toString('hex'));
  }

  private get refreshSecret(): string {
    return String(this.config.get('JWT_REFRESH_SECRET'));
  }

  get refreshTtlMs(): number {
    return Number(this.config.get('JWT_REFRESH_TTL_DAYS') ?? 7) * 24 * 3_600_000;
  }

  private hashRefresh(token: string): string {
    return hmacHex(this.refreshSecret, token);
  }

  private async issueTokens(user: { id: string; role: string }) {
    const accessToken = await this.jwt.signAsync({ sub: user.id, role: user.role });
    const refreshToken = randomBytes(48).toString('base64url');
    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: this.hashRefresh(refreshToken),
        expiresAt: new Date(Date.now() + this.refreshTtlMs),
      },
    });
    return { accessToken, refreshToken };
  }

  private async toSessionUser(userId: string): Promise<SessionUser> {
    const u = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { id: true, email: true, role: true, barber: { select: { id: true, displayName: true } } },
    });
    return {
      id: u.id,
      email: u.email,
      role: u.role,
      barberId: u.barber?.id ?? null,
      displayName: u.barber?.displayName ?? null,
    };
  }

  async login(email: string, password: string, ip?: string) {
    const user = await this.prisma.user.findUnique({
      where: { email: email.trim().toLowerCase() },
      include: { barber: { select: { isActive: true } } },
    });
    const valid = await argon2.verify(user?.passwordHash ?? this.dummyHash, password).catch(() => false);
    const usable =
      !!user && valid && user.isActive && (user.role !== 'BARBER' || user.barber?.isActive === true);
    if (!usable || !user) {
      // Mensaje genérico: no revela si el correo existe, si la clave falló o si la cuenta está inactiva.
      throw new UnauthorizedException({ code: 'INVALID_CREDENTIALS', message: 'Credenciales incorrectas' });
    }
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    const tokens = await this.issueTokens(user);
    await this.audit.log(this.prisma, {
      actorUserId: user.id,
      action: 'LOGIN',
      entityType: 'User',
      entityId: user.id,
      reason: 'Inicio de sesión',
      ip,
    });
    return { ...tokens, user: await this.toSessionUser(user.id) };
  }

  /** Rota el refresh token. Si se reutiliza uno ya revocado, se asume robo y se cierran todas las sesiones. */
  async refresh(rawToken: string | undefined) {
    if (!rawToken) throw new UnauthorizedException('Sesión no válida');
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: this.hashRefresh(rawToken) },
      include: { user: { include: { barber: { select: { isActive: true } } } } },
    });
    if (!stored) throw new UnauthorizedException('Sesión no válida');
    if (stored.revokedAt) {
      await this.prisma.refreshToken.updateMany({
        where: { userId: stored.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException('Sesión no válida');
    }
    const { user } = stored;
    const usable =
      stored.expiresAt > new Date() &&
      user.isActive &&
      (user.role !== 'BARBER' || user.barber?.isActive === true);
    if (!usable) throw new UnauthorizedException('Sesión no válida');

    // Revocación atómica: si dos peticiones rotan el mismo token, solo una gana.
    const revoked = await this.prisma.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (revoked.count === 0) throw new UnauthorizedException('Sesión no válida');

    const tokens = await this.issueTokens(user);
    return { ...tokens, user: await this.toSessionUser(user.id) };
  }

  async logout(rawToken: string | undefined): Promise<void> {
    if (!rawToken) return;
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: this.hashRefresh(rawToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  me(userId: string) {
    return this.toSessionUser(userId);
  }

  async changePassword(userId: string, current: string, next: string, ip?: string): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await argon2.verify(user.passwordHash, current).catch(() => false))) {
      throw new UnauthorizedException({ code: 'INVALID_CREDENTIALS', message: 'La contraseña actual es incorrecta' });
    }
    const passwordHash = await argon2.hash(next);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { passwordHash } });
      // Cierra todas las sesiones abiertas.
      await tx.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
      await this.audit.log(tx, {
        actorUserId: userId,
        action: 'PASSWORD_CHANGE',
        entityType: 'User',
        entityId: userId,
        reason: 'Cambio de contraseña por el propio usuario',
        ip,
      });
    });
  }
}
