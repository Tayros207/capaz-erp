import { describe, expect, it } from 'vitest';
import { planDe } from './maquinas.js';

const HOY = '2027-03-10';
const plan = (cadaDias: number | null, desdeEl: string, ultimoPreventivo: string | null = null) => planDe({ cadaDias, desdeEl, ultimoPreventivo }, HOY);

describe('cuándo le toca a una máquina', () => {
  it('sin periodicidad no hay plan', () => {
    expect(plan(null, '2020-01-01')).toEqual({ proximo: null, situacion: 'sin_plan', diasParaElProximo: null });
  });
  it('se cuenta desde la fecha base hasta que haya un preventivo', () => {
    expect(plan(30, '2027-03-01')).toEqual({ proximo: '2027-03-31', situacion: 'al_dia', diasParaElProximo: 21 });
    expect(plan(30, '2020-01-01', '2027-03-01').proximo).toBe('2027-03-31');
  });
  it('un preventivo más viejo que la fecha base (historial pasado después) no la atrasa', () => {
    expect(plan(30, '2027-03-01', '2026-05-10')).toMatchObject({ proximo: '2027-03-31', situacion: 'al_dia' });
  });
  it('pronto desde 7 días antes y el mismo día; vencido al pasarse', () => {
    expect(plan(30, '2027-02-15').situacion).toBe('pronto');
    expect(plan(30, '2027-02-08')).toMatchObject({ proximo: '2027-03-10', situacion: 'pronto', diasParaElProximo: 0 });
    expect(plan(30, '2027-02-07')).toMatchObject({ situacion: 'vencido', diasParaElProximo: -1 });
    expect(plan(30, '2027-02-16').situacion).toBe('al_dia');
  });
});
