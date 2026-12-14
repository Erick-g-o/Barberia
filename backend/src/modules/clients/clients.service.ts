import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { normalizeColombianPhone } from '../../common/phone.util.js';
import { PrismaService } from '../../prisma/prisma.module.js';
import { AuditService } from '../audit/audit.service.js';
import type { AnonymizeClientDto, ClientListQueryDto, UpdateClientDto } from './clients.dto.js';

@Injectable()
export class ClientsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(q: ClientListQueryDto) {
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 25;
    const where: Prisma.ClientWhereInput = q.search
      ? {
          OR: [
            { firstName: { contains: q.search, mode: 'insensitive' } },
            { lastName: { contains: q.search, mode: 'insensitive' } },
            { phone: { contains: q.search.replace(/\D/g, '') || '__no__' } },
            { email: { contains: q.search, mode: 'insensitive' } },
          ],
        }
      : {};
    const [items, total] = await Promise.all([
      this.prisma.client.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.client.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  async get(id: string) {
    const client = await this.prisma.client.findUnique({ where: { id } });
    if (!client) throw new NotFoundException('Cliente no encontrado');
    return client;
  }

  /** Vista del barbero: solo datos mínimos y solo de clientes que tienen o tuvieron citas con él. */
  async getForBarber(clientId: string, barberId: string) {
    const client = await this.prisma.client.findFirst({
      where: { id: clientId, appointments: { some: { barberId } } },
      select: { id: true, firstName: true, lastName: true, phone: true },
    });
    if (!client) throw new NotFoundException('Cliente no encontrado');
    return client;
  }

  async update(id: string, dto: UpdateClientDto, actorUserId: string, ip?: string) {
    const { reason, phone, ...rest } = dto;
    let normalizedPhone: string | undefined;
    if (phone !== undefined) {
      const n = normalizeColombianPhone(phone);
      if (!n) throw new BadRequestException({ code: 'INVALID_PHONE', message: 'Ingrese un celular colombiano válido de 10 dígitos' });
      normalizedPhone = n;
    }
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.client.findUnique({ where: { id } });
      if (!before) throw new NotFoundException('Cliente no encontrado');
      const after = await tx.client.update({
        where: { id },
        data: { ...rest, ...(normalizedPhone && { phone: normalizedPhone }) },
      });
      await this.audit.log(tx, {
        actorUserId,
        action: 'CLIENT_UPDATE',
        entityType: 'Client',
        entityId: id,
        clientId: id,
        reason,
        before,
        after,
        ip,
      });
      return after;
    });
  }

  /** Derecho de supresión (Ley 1581): borra los datos personales conservando el historial de citas. */
  async anonymize(id: string, dto: AnonymizeClientDto, actorUserId: string, ip?: string) {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.client.findUnique({ where: { id } });
      if (!before) throw new NotFoundException('Cliente no encontrado');
      if (before.anonymizedAt) throw new ConflictException({ code: 'ALREADY_ANONYMIZED', message: 'El cliente ya fue anonimizado' });
      const pending = await tx.appointment.count({
        where: { clientId: id, status: 'CONFIRMED', endsAt: { gt: new Date() } },
      });
      if (pending > 0) {
        throw new ConflictException({
          code: 'HAS_PENDING_APPOINTMENTS',
          message: 'El cliente tiene citas pendientes. Cancélelas antes de anonimizar',
        });
      }
      const after = await tx.client.update({
        where: { id },
        data: {
          firstName: 'Anónimo',
          lastName: 'Anónimo',
          phone: `anon-${id}`,
          email: `anon-${id}@anonimo.invalid`,
          anonymizedAt: new Date(),
        },
      });
      // En auditoría no se conservan los datos personales anteriores del cliente anonimizado.
      await this.audit.log(tx, {
        actorUserId,
        action: 'CLIENT_ANONYMIZE',
        entityType: 'Client',
        entityId: id,
        clientId: id,
        reason: dto.reason,
        ip,
      });
      return { id: after.id, anonymizedAt: after.anonymizedAt };
    });
  }
}
