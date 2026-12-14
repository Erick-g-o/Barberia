import { Injectable } from '@nestjs/common';
import type { ShopSettings } from '@prisma/client';
import type { ShopRules } from '../../common/slot-rules.js';
import { parseHm } from '../../common/time.util.js';
import type { DbClient } from '../../prisma/db.types.js';
import { PrismaService } from '../../prisma/prisma.module.js';
import type { UpdateSettingsDto } from './settings.dto.js';
import { AuditService } from '../audit/audit.service.js';
import { BadRequestException } from '@nestjs/common';

export function toShopRules(s: ShopSettings): ShopRules {
  return {
    openMin: parseHm(s.openTime),
    closeMin: parseHm(s.closeTime),
    stepMin: s.slotStepMinutes,
    minAdvanceMin: s.minAdvanceMinutes,
    maxAdvanceDays: s.maxAdvanceDays,
  };
}

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Devuelve la fila única de configuración (la crea con valores por defecto si no existe). */
  get(db: DbClient = this.prisma): Promise<ShopSettings> {
    return db.shopSettings.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });
  }

  async update(dto: UpdateSettingsDto, actorUserId: string, ip?: string): Promise<ShopSettings> {
    const before = await this.get();
    const next = { ...before, ...stripUndefined({ ...dto, reason: undefined }) };
    if (parseHm(next.openTime) >= parseHm(next.closeTime)) {
      throw new BadRequestException({
        code: 'INVALID_HOURS',
        message: 'La hora de apertura debe ser anterior a la de cierre',
      });
    }
    return this.prisma.$transaction(async (tx) => {
      const after = await tx.shopSettings.update({
        where: { id: 1 },
        data: stripUndefined({ ...dto, reason: undefined }),
      });
      await this.audit.log(tx, {
        actorUserId,
        action: 'SETTINGS_UPDATE',
        entityType: 'ShopSettings',
        entityId: '1',
        reason: dto.reason,
        before,
        after,
        ip,
      });
      return after;
    });
  }
}

function stripUndefined<T extends object>(obj: T): Partial<T> {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>;
}
