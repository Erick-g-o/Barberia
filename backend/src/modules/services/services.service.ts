import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.module.js';
import { AuditService } from '../audit/audit.service.js';
import type { CreateServiceDto, UpdateServiceDto } from './services.dto.js';

@Injectable()
export class ServicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  list() {
    return this.prisma.service.findMany({ orderBy: { name: 'asc' } });
  }

  listPublic() {
    return this.prisma.service.findMany({
      where: { isActive: true },
      select: { id: true, name: true, durationMinutes: true, price: true },
      orderBy: { durationMinutes: 'asc' },
    });
  }

  create(dto: CreateServiceDto, actorUserId: string, ip?: string) {
    return this.prisma.$transaction(async (tx) => {
      const service = await tx.service.create({ data: dto });
      await this.audit.log(tx, {
        actorUserId,
        action: 'SERVICE_CREATE',
        entityType: 'Service',
        entityId: service.id,
        reason: 'Alta de servicio',
        after: service,
        ip,
      });
      return service;
    });
  }

  /** Cambiar la duración solo afecta reservas futuras: cada cita guarda su propia duración. */
  update(id: string, dto: UpdateServiceDto, actorUserId: string, ip?: string) {
    const { reason, ...data } = dto;
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.service.findUnique({ where: { id } });
      if (!before) throw new NotFoundException('Servicio no encontrado');
      const after = await tx.service.update({ where: { id }, data });
      await this.audit.log(tx, {
        actorUserId,
        action: 'SERVICE_UPDATE',
        entityType: 'Service',
        entityId: id,
        reason: reason ?? 'Actualización de servicio',
        before,
        after,
        ip,
      });
      return after;
    });
  }
}
