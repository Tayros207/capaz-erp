import { describe, expect, it } from 'vitest';
import { diaAnterior, moverMes, nombreDelDia, nombreDelMes, porDia, repartir, semanasDe, type Evento } from './logica.ts';

describe('agenda', () => {
  it('arma las semanas de lunes a domingo completando con los días vecinos', () => {
    const s = semanasDe('2026-12'); // el 1 de diciembre de 2026 es martes
    expect(s[0]).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(s.at(-1)!.at(-1)).toBe('2027-01-03');
    expect(s.every((x) => x.length === 7)).toBe(true);
  });

  it('cambia de mes cruzando el año y dice los nombres', () => {
    expect([moverMes('2026-12', 1), moverMes('2027-01', -1)]).toEqual(['2027-01', '2026-12']);
    expect(nombreDelMes('2026-12')).toBe('Diciembre 2026');
    expect(nombreDelDia('2026-12-01')).toBe('martes 1 de diciembre');
  });

  it('separa lo del mes de lo atrasado, lo más antiguo primero', () => {
    const e = (id: string, dia: string) => ({ id, dia }) as Evento;
    const r = repartir([e('mes', '2026-12-20'), e('ayer', '2026-12-13'), e('julio', '2026-07-02'), e('hoy', '2026-12-14')], '2026-11-30', '2027-01-03', '2026-12-14');
    expect(r.eventos.map((x) => x.id)).toEqual(['mes', 'ayer', 'hoy']);
    expect(r.atrasados.map((x) => x.id)).toEqual(['julio', 'ayer']);
    expect(diaAnterior('2027-01-01')).toBe('2026-12-31');
  });

  it('agrupa por día', () => {
    const e = (id: string, dia: string) => ({ id, dia }) as Evento;
    expect([...porDia([e('a', '2026-12-01'), e('b', '2026-12-02'), e('c', '2026-12-01')]).get('2026-12-01')!.map((x) => x.id)]).toEqual(['a', 'c']);
  });
});
