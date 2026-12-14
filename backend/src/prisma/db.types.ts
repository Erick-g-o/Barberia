import type { Prisma } from '@prisma/client';

/** Cliente de base de datos: sirve tanto el PrismaService como una transacción interactiva. */
export type DbClient = Prisma.TransactionClient;

export const TX_OPTIONS = { maxWait: 5000, timeout: 10000 } as const;
