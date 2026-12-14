import { describe, expect, it } from 'vitest';
import {
  addDaysYmd,
  bogotaLocalToIso,
  extractApiError,
  isoToBogotaDate,
  isoToBogotaHm24,
} from './date.util';

describe('date.util (America/Bogota)', () => {
  it('convierte fecha y hora local de Bogotá a ISO UTC y viceversa', () => {
    const iso = bogotaLocalToIso('2030-06-10', '08:30');
    expect(iso).toBe('2030-06-10T13:30:00.000Z');
    expect(isoToBogotaDate(iso)).toBe('2030-06-10');
    expect(isoToBogotaHm24(iso)).toBe('08:30');
  });

  it('mantiene el día local de Bogotá cuando en UTC ya cambió de día', () => {
    const iso = bogotaLocalToIso('2030-06-10', '19:00');
    expect(iso).toBe('2030-06-11T00:00:00.000Z');
    expect(isoToBogotaDate(iso)).toBe('2030-06-10');
  });

  it('suma días a una cadena YYYY-MM-DD', () => {
    expect(addDaysYmd('2030-06-29', 3)).toBe('2030-07-02');
  });

  it('extrae mensajes estructurados de error de la API', () => {
    const err = {
      error: { code: 'SLOT_TAKEN', message: 'Horario ocupado', details: ['campo a'] },
    };
    expect(extractApiError(err)).toEqual({
      code: 'SLOT_TAKEN',
      message: 'Horario ocupado (campo a)',
      details: ['campo a'],
    });
  });
});
