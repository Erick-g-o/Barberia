import { localToUtc, MS_PER_DAY, utcToLocal } from './time.util.js';

/** Reglas puras de disponibilidad (sin acceso a base de datos). Una sola fuente de verdad. */

export interface ShopRules {
  openMin: number;
  closeMin: number;
  stepMin: number;
  minAdvanceMin: number;
  maxAdvanceDays: number;
}

export interface DaySchedule {
  isWorking: boolean;
  startMin: number;
  endMin: number;
  breakStartMin: number | null;
  breakEndMin: number | null;
}

export interface Interval {
  startsAt: Date;
  endsAt: Date;
}

export interface DayContext {
  date: string; // YYYY-MM-DD local
  shop: ShopRules;
  schedule: DaySchedule | null;
  blocks: Interval[];
  appointments: Interval[];
  now: Date;
}

export type SlotRejection =
  | 'INVALID_SLOT'
  | 'NOT_WORKING'
  | 'OUTSIDE_HOURS'
  | 'BREAK'
  | 'TOO_SOON'
  | 'TOO_FAR'
  | 'BLOCKED'
  | 'SLOT_TAKEN';

const overlaps = (aStart: Date, aEnd: Date, b: Interval): boolean =>
  aStart < b.endsAt && aEnd > b.startsAt;

/** ¿El rango [startMin, endMin) cabe en la jornada del barbero, dentro del horario general y fuera del descanso? */
export function fitsSchedule(
  shop: ShopRules,
  schedule: DaySchedule | null,
  startMin: number,
  endMin: number,
): 'NOT_WORKING' | 'OUTSIDE_HOURS' | 'BREAK' | null {
  if (!schedule || !schedule.isWorking) return 'NOT_WORKING';
  const from = Math.max(shop.openMin, schedule.startMin);
  const to = Math.min(shop.closeMin, schedule.endMin);
  if (startMin < from || endMin > to) return 'OUTSIDE_HOURS';
  const { breakStartMin: bs, breakEndMin: be } = schedule;
  if (bs !== null && be !== null && startMin < be && endMin > bs) return 'BREAK';
  return null;
}

/**
 * Evalúa si [start, end) puede reservarse. Devuelve null si es válido o el motivo del rechazo.
 * `staff = true` omite la antelación mínima/máxima (citas manuales y reprogramaciones),
 * pero nunca permite citas ya terminadas.
 */
export function evaluateSlot(
  ctx: DayContext,
  start: Date,
  end: Date,
  staff = false,
): SlotRejection | null {
  const s = utcToLocal(start);
  const e = utcToLocal(end);
  if (!(end > start) || s.date !== ctx.date || e.date !== ctx.date) return 'INVALID_SLOT';
  if (s.minutes < ctx.shop.openMin || (s.minutes - ctx.shop.openMin) % ctx.shop.stepMin !== 0) {
    return 'INVALID_SLOT';
  }

  const fit = fitsSchedule(ctx.shop, ctx.schedule, s.minutes, e.minutes);
  if (fit) return fit;

  if (staff) {
    if (end <= ctx.now) return 'TOO_SOON';
  } else {
    if (start.getTime() < ctx.now.getTime() + ctx.shop.minAdvanceMin * 60_000) return 'TOO_SOON';
    if (start.getTime() > ctx.now.getTime() + ctx.shop.maxAdvanceDays * MS_PER_DAY) {
      return 'TOO_FAR';
    }
  }

  if (ctx.blocks.some((b) => overlaps(start, end, b))) return 'BLOCKED';
  if (ctx.appointments.some((a) => overlaps(start, end, a))) return 'SLOT_TAKEN';
  return null;
}

/** Horarios de inicio libres de un día para un servicio de `durationMin` minutos. */
export function listFreeSlots(ctx: DayContext, durationMin: number, staff = false): Date[] {
  if (!ctx.schedule || !ctx.schedule.isWorking) return [];
  const { shop, schedule } = ctx;
  const from = Math.max(shop.openMin, schedule.startMin);
  const to = Math.min(shop.closeMin, schedule.endMin);
  const firstAligned = shop.openMin + Math.ceil((from - shop.openMin) / shop.stepMin) * shop.stepMin;

  const slots: Date[] = [];
  for (let m = firstAligned; m + durationMin <= to; m += shop.stepMin) {
    const start = localToUtc(ctx.date, m);
    const end = new Date(start.getTime() + durationMin * 60_000);
    if (evaluateSlot(ctx, start, end, staff) === null) slots.push(start);
  }
  return slots;
}
