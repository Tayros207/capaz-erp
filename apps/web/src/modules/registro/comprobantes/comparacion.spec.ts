import { describe, expect, it } from 'vitest';
import type { FilaDeRegistro } from '../contador/declaracion/registros.ts';
import { compararMes } from './comparacion.ts';

const fila = (c: Partial<FilaDeRegistro>) => ({ tipo: '01', totalCentimos: 0, baseCentimos: 0, igvCentimos: 0, suma: true, anulado: false, ...c }) as FilaDeRegistro;

describe('compararMes', () => {
  it('resta ventas a compras, en general y entre comprobantes del mismo tipo', () => {
    const r = compararMes(
      [fila({ totalCentimos: 100_000 }), fila({ tipo: '03', totalCentimos: 5_000 })],
      [fila({ totalCentimos: 40_000 }), fila({ tipo: '03', totalCentimos: 90_000 })],
    );
    expect(r.general).toEqual({ compras: 105_000, ventas: 130_000, diferencia: -25_000 });
    expect(r.porTipo.map((c) => [c.tipo, c.diferencia])).toEqual([['01', 60_000], ['03', -85_000]]);
  });

  it('muestra factura y boleta aunque no haya nada, y los demás solo si hay', () => {
    expect(compararMes([], []).porTipo.map((c) => c.tipo)).toEqual(['01', '03']);
    expect(compararMes([fila({ tipo: '14', totalCentimos: 1_000 })], []).porTipo.map((c) => c.tipo)).toEqual(['01', '03', '14']);
  });

  it('no suma lo anulado ni lo que está en otra moneda sin tipo de cambio', () => {
    const r = compararMes([fila({ totalCentimos: 7_000, anulado: true }), fila({ totalCentimos: 9_000, suma: false })], []);
    expect(r.general.diferencia).toBe(0);
    expect(r.sinSumar).toBe(1);
  });
});
