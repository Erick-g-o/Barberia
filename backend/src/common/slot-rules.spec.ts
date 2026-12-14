import { describe, expect, it } from 'vitest';
import { evaluateSlot, listFreeSlots, type DayContext } from './slot-rules.js';
import { formatHm, localToUtc, utcToLocal, weekdayOf } from './time.util.js';

const DATE = '2030-06-10'; // lunes
const base = (over: Partial<DayContext> = {}): DayContext => ({
  date: DATE,
  shop: { openMin: 480, closeMin: 1140, stepMin: 30, minAdvanceMin: 60, maxAdvanceDays: 36500 },
  schedule: { isWorking: true, startMin: 480, endMin: 1140, breakStartMin: 720, breakEndMin: 780 },
  blocks: [],
  appointments: [],
  now: new Date('2030-06-01T00:00:00Z'),
  ...over,
});
const at = (hm: string) => localToUtc(DATE, Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3)));
const range = (from: string, minutes: number) => {
  const s = at(from);
  return [s, new Date(s.getTime() + minutes * 60_000)] as const;
};

describe('time.util (America/Bogota, UTC-5)', () => {
  it('convierte hora local a UTC y de vuelta', () => {
    const d = localToUtc(DATE, 8 * 60);
    expect(d.toISOString()).toBe('2030-06-10T13:00:00.000Z');
    expect(utcToLocal(d)).toEqual({ date: DATE, minutes: 480, weekday: 1 });
    expect(weekdayOf(DATE)).toBe(1);
    expect(formatHm(510)).toBe('08:30');
  });
  it('una cita a las 7 p. m. locales cae al día siguiente en UTC pero sigue siendo el día local', () => {
    expect(utcToLocal(new Date('2030-06-11T00:30:00Z')).date).toBe(DATE);
  });
});

describe('evaluateSlot', () => {
  it('acepta un horario válido', () => {
    expect(evaluateSlot(base(), ...range('09:00', 60))).toBeNull();
  });
  it('rechaza horarios no alineados a la rejilla', () => {
    expect(evaluateSlot(base(), ...range('09:10', 60))).toBe('INVALID_SLOT');
  });
  it('rechaza antes de abrir y después de cerrar (incluye citas que terminan tarde)', () => {
    expect(evaluateSlot(base(), ...range('07:30', 60))).toBe('INVALID_SLOT');
    expect(evaluateSlot(base(), ...range('18:30', 60))).toBe('OUTSIDE_HOURS');
    expect(evaluateSlot(base(), ...range('18:00', 60))).toBeNull();
  });
  it('rechaza durante el descanso, incluso si solo lo toca parcialmente', () => {
    expect(evaluateSlot(base(), ...range('12:00', 60))).toBe('BREAK');
    expect(evaluateSlot(base(), ...range('11:30', 60))).toBe('BREAK');
    expect(evaluateSlot(base(), ...range('13:00', 60))).toBeNull();
  });
  it('rechaza si el barbero no trabaja ese día', () => {
    expect(evaluateSlot(base({ schedule: null }), ...range('09:00', 60))).toBe('NOT_WORKING');
  });
  it('rechaza bloqueos y citas solapadas, pero permite citas contiguas', () => {
    const [bs, be] = range('10:00', 60);
    const ctx = base({ blocks: [{ startsAt: bs, endsAt: be }] });
    expect(evaluateSlot(ctx, ...range('09:30', 60))).toBe('BLOCKED');
    expect(evaluateSlot(ctx, ...range('09:00', 60))).toBeNull();
    const ctx2 = base({ appointments: [{ startsAt: bs, endsAt: be }] });
    expect(evaluateSlot(ctx2, ...range('10:30', 60))).toBe('SLOT_TAKEN');
    expect(evaluateSlot(ctx2, ...range('11:00', 60))).toBeNull();
  });
  it('aplica antelación mínima y máxima al público, no al personal', () => {
    const now = new Date(at('09:00').getTime() - 30 * 60_000);
    expect(evaluateSlot(base({ now }), ...range('09:00', 60))).toBe('TOO_SOON');
    expect(evaluateSlot(base({ now }), ...range('09:00', 60), true)).toBeNull();
    const far = base({ shop: { ...base().shop, maxAdvanceDays: 1 } });
    expect(evaluateSlot(far, ...range('09:00', 60))).toBe('TOO_FAR');
    const pasada = base({ now: new Date(at('12:00').getTime() + 3_600_000 * 8) });
    expect(evaluateSlot(pasada, ...range('09:00', 60), true)).toBe('TOO_SOON');
  });
});

describe('listFreeSlots', () => {
  it('genera horarios cada 30 min respetando descanso y cierre', () => {
    const slots = listFreeSlots(base(), 60).map((d) => formatHm(utcToLocal(d).minutes));
    expect(slots[0]).toBe('08:00');
    expect(slots).not.toContain('11:30');
    expect(slots).not.toContain('12:00');
    expect(slots).toContain('13:00');
    expect(slots.at(-1)).toBe('18:00');
  });
  it('una cita de 90 min bloquea el intervalo completo', () => {
    const [s, e] = range('09:00', 90);
    const slots = listFreeSlots(base({ appointments: [{ startsAt: s, endsAt: e }] }), 60).map((d) =>
      formatHm(utcToLocal(d).minutes),
    );
    expect(slots).toContain('08:00');
    expect(slots).not.toContain('08:30');
    expect(slots).not.toContain('09:30');
    expect(slots).not.toContain('10:00');
    expect(slots).toContain('10:30');
  });
  it('no devuelve horarios si el barbero no trabaja', () => {
    expect(listFreeSlots(base({ schedule: null }), 60)).toEqual([]);
  });
});
