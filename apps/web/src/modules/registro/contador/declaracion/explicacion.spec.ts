import { describe, expect, it } from 'vitest';
import { formatearSoles, TIPOS_DE_COMPROBANTE } from '@capaz/shared';
import { ayudaDelTipo, cuentasDelMes, GLOSARIO } from './explicacion.ts';
import { liquidar } from './liquidacion.ts';
import type { FilaDeRegistro } from './registros.ts';

const fila = (f: Partial<FilaDeRegistro>): FilaDeRegistro => ({
  fecha: '2026-11-10', tipo: '01', serie: 'F001', numero: '1', contacto: 'Cliente', documentoTipo: 'ruc', documentoNumero: '20100070970',
  baseCentimos: 10_000, igvCentimos: 1_800, noGravadoCentimos: 0, totalCentimos: 11_800, moneda: 'PEN', tipoCambioMilesimas: null, modifica: '', anulado: false, suma: true, fuente: 'comprobantes', ...f,
} as FilaDeRegistro);

describe('cuentas del mes', () => {
  it('explica el IGV y la renta con los mismos números de la liquidación', () => {
    const l = liquidar([fila({})], [fila({ tipo: '01', baseCentimos: 5_000, igvCentimos: 900, totalCentimos: 5_900 })], 'rmt');
    const [igv, renta, total] = cuentasDelMes(l);
    expect(igv?.pasos.map((p) => p.valor)).toEqual([formatearSoles(1_800), formatearSoles(900), formatearSoles(900)]);
    expect(igv?.pasos.at(-1)).toMatchObject({ signo: '=', texto: 'IGV por pagar' });
    expect(renta?.pasos.map((p) => p.valor)).toEqual([formatearSoles(10_000), '1 %', formatearSoles(l.pagoACuentaCentimos)]);
    expect(total?.pasos[0]?.valor).toBe(formatearSoles(l.totalAPagarCentimos));
  });

  it('dice que queda a favor cuando el crédito supera al IGV de ventas', () => {
    const l = liquidar([fila({ baseCentimos: 1_000, igvCentimos: 180, totalCentimos: 1_180 })], [fila({ baseCentimos: 10_000, igvCentimos: 1_800, totalCentimos: 11_800 })], 'rmt');
    const ultimo = cuentasDelMes(l)[0]?.pasos.at(-1);
    expect(ultimo?.texto).toMatch(/queda a favor/);
    expect(ultimo?.valor).toBe(formatearSoles(l.saldoAFavorSiguienteCentimos));
  });

  it('muestra el saldo anterior y el IGV de boletas solo si existen, y la boleta no se descuenta', () => {
    const sin = cuentasDelMes(liquidar([fila({})], [], 'rmt'))[0]?.pasos.map((p) => p.texto) ?? [];
    expect(sin.some((t) => /Saldo a favor del mes anterior|boleta/.test(t))).toBe(false);
    const con = cuentasDelMes(liquidar([fila({})], [fila({ tipo: '03', serie: 'B001', baseCentimos: 1_000, igvCentimos: 180, totalCentimos: 1_180 })], 'rmt', 500))[0]?.pasos ?? [];
    expect(con.find((p) => /boleta o ticket/.test(p.texto))).toMatchObject({ signo: '·', valor: formatearSoles(180) });
    expect(con.find((p) => /mes anterior/.test(p.texto))?.valor).toBe(formatearSoles(500));
    expect(con.at(-1)?.valor).toBe(formatearSoles(1_800 - 500));
  });

  it('respeta la tasa que puso el contador', () => {
    const l = liquidar([fila({})], [], 'rmt', 0, 800);
    expect(cuentasDelMes(l)[1]?.pasos[1]?.valor).toBe('0.8 %');
  });

  it('en el Nuevo RUS no hay cuentas que explicar', () => {
    expect(cuentasDelMes(liquidar([fila({})], [], 'nrus'))).toEqual([]);
  });
});

describe('ayudas de conceptos', () => {
  it('todo tipo de comprobante tiene su ayuda, en compras y en ventas', () => {
    for (const t of TIPOS_DE_COMPROBANTE) for (const s of ['venta', 'compra'] as const) expect(ayudaDelTipo(t, s).length).toBeGreaterThan(10);
  });
  it('en compras avisa que la boleta no da crédito', () => {
    expect(ayudaDelTipo('03', 'compra')).toMatch(/no se descuenta/);
    expect(ayudaDelTipo('01', 'compra')).toMatch(/crédito fiscal/);
  });
  it('el glosario no repite términos', () => {
    const nombres = GLOSARIO.map((g) => g.termino);
    expect(new Set(nombres).size).toBe(nombres.length);
  });
});
