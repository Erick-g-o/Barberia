/** Detecta la violación de una restricción de exclusión de PostgreSQL (SQLSTATE 23P01). */
export function isExclusionViolation(error: unknown): boolean {
  const e = error as { message?: string; meta?: { code?: string }; code?: string } | null;
  if (!e) return false;
  if (e.meta?.code === '23P01') return true;
  const msg = String(e.message ?? '');
  return msg.includes('exclusion constraint') || msg.includes('_no_overlap');
}

export function prismaCode(error: unknown): string | undefined {
  const e = error as { code?: unknown; name?: string } | null;
  return e && e.name === 'PrismaClientKnownRequestError' ? String(e.code) : undefined;
}
