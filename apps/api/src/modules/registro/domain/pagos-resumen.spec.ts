import { describe, expect, it } from 'vitest';
import { inicioDeMes, inicioDeSemana, rangoDeGasto } from './pagos-resumen.js';

describe('semana y mes del resumen', () => {
  it('la semana empieza el lunes', () => {
    expect(inicioDeSemana('2026-12-14')).toBe('2026-12-14'); // lunes
    expect(inicioDeSemana('2026-12-15')).toBe('2026-12-14'); // martes
    expect(inicioDeSemana('2026-12-20')).toBe('2026-12-14'); // domingo
    expect(inicioDeSemana('2027-01-01')).toBe('2026-12-28'); // cruza el año
  });

  it('el mes empieza el día 1', () => {
    expect(inicioDeMes('2026-12-15')).toBe('2026-12-01');
  });

  it('el gasto va de lo indicado o, sin indicar, del mes hasta hoy', () => {
    expect(rangoDeGasto('2026-12-15')).toEqual({ desde: '2026-12-01', hasta: '2026-12-15' });
    expect(rangoDeGasto('2026-12-15', '2026-11-01', '2026-11-30')).toEqual({ desde: '2026-11-01', hasta: '2026-11-30' });
    expect(rangoDeGasto('2026-12-15', undefined, '2026-11-20')).toEqual({ desde: '2026-11-01', hasta: '2026-11-20' });
  });
});
