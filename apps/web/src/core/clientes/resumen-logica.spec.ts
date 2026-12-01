import { describe, expect, it } from 'vitest';
import { cuentaDe, mensajeDeSaldo } from './resumen-logica.ts';

const d = (id: string, saldoCentimos: number, vencida: boolean, venceEn: string | null) => ({ id, saldoCentimos, vencida, venceEn, fecha: '2026-11-01' });

describe('cuenta de un cliente', () => {
  it('suma lo que debe y lo vencido, y propone cobrar primero la vencida más antigua', () => {
    const c = cuentaDe([d('nueva', 100, false, '2026-12-20'), d('vieja', 200, true, '2026-10-01'), d('otra', 50, true, '2026-11-01'), d('pagada', 0, false, null)]);
    expect(c).toEqual({ debeCentimos: 350, vencidoCentimos: 250, primera: 'vieja', cuantas: 3 });
  });

  it('el mensaje solo reclama si de verdad debe', () => {
    expect(mensajeDeSaldo('Ana', cuentaDe([]))).toBe('Hola Ana, ');
    expect(mensajeDeSaldo('Ana', cuentaDe([d('a', 39000, true, '2026-10-01')]))).toContain('S/ 390.00 (S/ 390.00 ya vencido)');
  });
});
