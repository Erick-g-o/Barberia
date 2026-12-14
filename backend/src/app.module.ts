import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { JwtAuthGuard, RolesGuard } from './common/guards.js';
import { validateEnv } from './config/env.validation.js';
import { HealthController } from './health.controller.js';
import { AppointmentsModule } from './modules/appointments/appointments.module.js';
import { AuditModule } from './modules/audit/audit.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { AvailabilityModule } from './modules/availability/availability.module.js';
import { BarbersModule } from './modules/barbers/barbers.module.js';
import { ClientsModule } from './modules/clients/clients.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { PublicModule } from './modules/public/public.module.js';
import { ServicesModule } from './modules/services/services.module.js';
import { SettingsModule } from './modules/settings/settings.module.js';
import { StatsModule } from './modules/stats/stats.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    // Límite global: 100 peticiones por minuto por IP; login y rutas públicas tienen límites más estrictos.
    // Solo se desactiva cuando NODE_ENV=test (pruebas automatizadas con ráfagas de peticiones).
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60_000, limit: 100 }],
      skipIf: () => process.env.NODE_ENV === 'test',
    }),
    ScheduleModule.forRoot(),
    PrismaModule,
    AuditModule,
    SettingsModule,
    NotificationsModule,
    AuthModule,
    UsersModule,
    BarbersModule,
    ClientsModule,
    ServicesModule,
    AvailabilityModule,
    AppointmentsModule,
    StatsModule,
    PublicModule,
  ],
  controllers: [HealthController],
  providers: [
    // Orden: límite de peticiones -> autenticación (todo protegido salvo @Public) -> roles.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
