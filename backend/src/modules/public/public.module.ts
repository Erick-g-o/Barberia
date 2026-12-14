import { Module } from '@nestjs/common';
import { AppointmentsModule } from '../appointments/appointments.module.js';
import { AvailabilityModule } from '../availability/availability.module.js';
import { BarbersModule } from '../barbers/barbers.module.js';
import { ServicesModule } from '../services/services.module.js';
import { PublicController } from './public.controller.js';

@Module({
  imports: [AppointmentsModule, AvailabilityModule, BarbersModule, ServicesModule],
  controllers: [PublicController],
})
export class PublicModule {}
