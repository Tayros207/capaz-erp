import { describe, expect, it } from 'vitest';
import { acumularAnio, avisosDeLaTasa, completitudDelMes, ingresosHastaElMes, pedidosSinComprobante, tasaDelRegimen, topeDe300Uit, type PedidoDelPeriodo } from './estimacion.js';
import { liquidar } from './liquidacion.js';
import { comprobanteDePrueba } from './pruebas-de-tributos.js';
import { rangoDelMes, registroDeVentas } from './registros.js';

const DICIEMBRE = rangoDelMes('2026-12');
const pedido = (id: string, totalCentimos = 11_800): PedidoDelPeriodo => ({ id, codigo: `PED-${id}`, clienteNombre: 'Cliente', fecha: '2026-12-10', totalCentimos, igvCentimos: 1_800 });
const venta = (c: Parameters<typeof comprobanteDePrueba>[0] = {}) => comprobanteDePrueba({ id: 'v1', ...c });
const mirar = (comprobantes: ReturnType<typeof venta>[], pedidos: PedidoDelPeriodo[] | null) => completitudDelMes({ ventas: registroDeVentas(comprobantes, DICIEMBRE), compras: [], comprobantes, pedidos });

describe('completitudDelMes', () => {
  it('sin ventas anotadas está incompleto, aunque no se vean los pedidos', () => {
    expect(mirar([], null)).toMatchObject({ completo: false, ventasAnotadas: 0, pedidosSinComprobante: null });
    expect(mirar([], []).falta[0]).toContain('No hay ninguna venta');
  });

  it('con un pedido sin comprobante está incompleto; anotado, completo', () => {
    const deP1 = venta({ origenTipo: 'pedido', origenId: 'p1' });
    expect(mirar([deP1], [pedido('p1'), pedido('p2')])).toMatchObject({ completo: false, pedidosSinComprobante: 1, sinComprobanteCentimos: 11_800 });
    expect(mirar([deP1], [pedido('p1')])).toMatchObject({ completo: true, falta: [] });
    // Un pedido de cortesía (S/ 0) no se factura.
    expect(mirar([deP1], [pedido('p1'), pedido('p3', 0)]).completo).toBe(true);
  });

  it('una venta en dólares sin tipo de cambio no suma: falta', () => {
    expect(mirar([venta(), venta({ id: 'v2', numero: '2', moneda: 'USD' })], []).falta[0]).toContain('tipo de cambio');
  });

  it('un comprobante anulado no cubre al pedido', () => {
    expect(pedidosSinComprobante([pedido('p1')], [venta({ origenTipo: 'pedido', origenId: 'p1', estado: 'anulado', anulacion: 'baja' })])).toHaveLength(1);
  });
});

describe('la renta del MYPE Tributario', () => {
  const tope = topeDe300Uit(2026);

  it('es 1 % hasta 300 UIT (S/ 1,650,000 en 2026) y 1.5 % desde el mes en que las pasa', () => {
    expect(tope).toBe(165_000_000);
    expect(tasaDelRegimen('rmt', { ingresosCentimos: tope, anio: 2026 })).toBe(1000);
    expect(tasaDelRegimen('rmt', { ingresosCentimos: tope + 1, anio: 2026 })).toBe(1500);
    expect(tasaDelRegimen('rmt', null)).toBe(1000);
    expect(tasaDelRegimen('rer', { ingresosCentimos: tope + 1, anio: 2026 })).toBe(1500);
  });

  it('la tasa que dio el contador manda, y si quedó por debajo se avisa', () => {
    const ventas = registroDeVentas([venta()], DICIEMBRE);
    const acumulado = { ingresosCentimos: tope + 1, anio: 2026 };
    expect(liquidar(ventas, [], 'rmt', 0, null, acumulado).pagoACuentaCentimos).toBe(150);
    const propia = liquidar(ventas, [], 'rmt', 0, 1000, acumulado);
    expect(propia.pagoACuentaCentimos).toBe(100);
    expect(avisosDeLaTasa(propia, { tasaDeRentaMilesimas: 1000, personalizada: true }, acumulado).join(' ')).toContain('menor que 1.5 %');
  });

  it('sin política guardada, el régimen y la tasa salen por confirmar', () => {
    const l = liquidar([], [], 'rmt');
    expect(avisosDeLaTasa(l, { tasaDeRentaMilesimas: null, personalizada: false }, { ingresosCentimos: 0, anio: 2026 })).toHaveLength(2);
    expect(avisosDeLaTasa(l, { tasaDeRentaMilesimas: 1000, personalizada: true }, { ingresosCentimos: 0, anio: 2026 })).toEqual([]);
  });
});

describe('el acumulado del año', () => {
  const comprobantes = [venta({ fechaEmision: '2026-11-10', baseCentimos: 1_000 }), venta({ id: 'v2', numero: '2', noGravadoCentimos: 500 })];

  it('suma de enero al mes indicado', () => {
    expect(ingresosHastaElMes(comprobantes, '2026-11')).toBe(1_000);
    expect(ingresosHastaElMes(comprobantes, '2026-12')).toBe(11_500);
    expect(ingresosHastaElMes(comprobantes, '2027-01')).toBe(0);
  });

  it('dice qué meses no tienen ventas y cuánto se lleva del tope', () => {
    const a = acumularAnio({ anio: 2026, hasta: '2026-12', regimen: 'rer', ventasDe: (m) => registroDeVentas(comprobantes, rangoDelMes(m)), comprasDe: () => [] });
    expect(a.mesesSinVentas).toHaveLength(10);
    expect(a).toMatchObject({ ingresosCentimos: 11_500, topeDeIngresos: { topeCentimos: 52_500_000, usadoPorcentaje: 0 }, tope300Uit: null });
    expect(acumularAnio({ anio: 2026, hasta: '2026-03', regimen: 'general', ventasDe: () => [], comprasDe: () => [] })).toMatchObject({ meses: { length: 3 }, topeDeIngresos: null });
  });
});
