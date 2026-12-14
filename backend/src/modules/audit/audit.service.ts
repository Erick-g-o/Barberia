import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { DbClient } from '../../prisma/db.types.js';
import { PrismaService } from '../../prisma/prisma.module.js';
import type { AuditQueryDto } from './audit.dto.js';

export interface AuditEntry {
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  clientId?: string | null;
  barberId?: string | null;
  /** Motivo obligatorio: toda acción auditada debe poder explicarse. */
  reason: string;
  before?: unknown;
  after?: unknown;
  ip?: string | null;
}

const toJson = (value: unknown): Prisma.InputJsonValue | undefined =>
  value === undefined ? undefined : (JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue);

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /** Registra un evento. Recibe el cliente de BD para participar en la misma transacción que la acción. */
  log(db: DbClient, e: AuditEntry) {
    return db.auditLog.create({
      data: {
        actorUserId: e.actorUserId ?? null,
        action: e.action,
        entityType: e.entityType,
        entityId: e.entityId ?? null,
        clientId: e.clientId ?? null,
        barberId: e.barberId ?? null,
        reason: e.reason,
        before: toJson(e.before),
        after: toJson(e.after),
        ip: e.ip ?? null,
      },
    });
  }

  async list(q: AuditQueryDto) {
    const where: Prisma.AuditLogWhereInput = {
      ...(q.actorUserId && { actorUserId: q.actorUserId }),
      ...(q.barberId && { barberId: q.barberId }),
      ...(q.clientId && { clientId: q.clientId }),
      ...(q.action && { action: q.action }),
      ...(q.entityType && { entityType: q.entityType }),
      ...((q.from || q.to) && {
        createdAt: {
          ...(q.from && { gte: new Date(q.from) }),
          ...(q.to && { lte: new Date(q.to) }),
        },
      }),
    };
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 50;
    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { actor: { select: { email: true, role: true } } },
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }
}
