import { describe, expect, it } from 'vitest';
import { queSigueDeLaDeuda } from './que-sigue.ts';

const deuda = (cambios: object) => ({ tipo: 'por_cobrar', estado: 'parcial', vencida: false, venceEn: null, saldoCentimos: 39000, contactoNombre: 'Grupo Horizonte', ...cambios }) as Parameters<typeof queSigueDeLaDeuda>[0];

describe('qué sigue en una deuda', () => {
  it('dice quién debe a quién', () => {
    expect(queSigueDeLaDeuda(deuda({})).titulo).toBe('Grupo Horizonte te debe S/ 390.00');
    expect(queSigueDeLaDeuda(deuda({ tipo: 'por_pagar' })).titulo).toBe('Debes S/ 390.00 a Grupo Horizonte');
  });

  it('marca la vencida con su fecha', () => {
    const q = queSigueDeLaDeuda(deuda({ vencida: true, venceEn: '2026-11-01' }));
    expect(q.tono).toBe('peligro');
    expect(q.texto).toContain('Venció el 01/11/2026.');
  });

  it('pagada o anulada no piden nada', () => {
    expect(queSigueDeLaDeuda(deuda({ saldoCentimos: 0, estado: 'pagada' })).tono).toBe('exito');
    expect(queSigueDeLaDeuda(deuda({ estado: 'anulada' })).tono).toBe('neutro');
  });
});
